import dns from 'node:dns';
import { BlockList, isIP } from 'node:net';
import { Agent, fetch as undiciFetch, type Response } from 'undici';
import { TranslatableError } from '@lookatme/shared';
import { AppError } from './errors.js';

/**
 * Requests to external services (weather, feeds, WordPress, web page checks).
 * Anti-SSRF protection: http/https only, no private, local or reserved addresses
 * (checked on the IP actually resolved on every connection and every redirect),
 * maximum time and maximum response size.
 */

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

/** True if the address is private, local or reserved. */
export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return blocked.check(address, 'ipv4');
  if (family === 6) {
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
    if (mapped) return blocked.check(mapped[1]!, 'ipv4');
    return blocked.check(address, 'ipv6');
  }
  return true;
}

export interface OutboundOptions {
  allowPrivate: boolean;
  timeoutMs?: number;
  maxBytes?: number;
  accept?: string;
}

export interface OutboundResponse {
  status: number;
  url: string;
  headers: Headers;
  /** Body as UTF-8 text. */
  body: string;
  /** Raw body (for images and other binary files). */
  bytes?: Buffer;
}

export type Fetcher = (
  url: string,
  opts?: { accept?: string; maxBytes?: number },
) => Promise<OutboundResponse>;

const MAX_REDIRECTS = 5;

function checkUrl(raw: string, allowPrivate: boolean): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new AppError('VALIDATION_ERROR', 'validation.invalidAddress');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AppError('VALIDATION_ERROR', 'validation.httpOnly');
  }
  if (url.username || url.password)
    throw new AppError('VALIDATION_ERROR', 'validation.invalidAddress');
  // IPs written in the address don't go through DNS resolution: they are checked here.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!allowPrivate && isIP(host) && isPrivateAddress(host)) {
    throw new AppError('VALIDATION_ERROR', 'errors.outbound.privateAddress');
  }
  return url;
}

function createAgent(allowPrivate: boolean): Agent {
  return new Agent({
    connect: {
      // Every connection checks the resolved IP: this also prevents DNS rebinding.
      lookup: (hostname, options, callback) => {
        dns.lookup(hostname, { all: true }, (err, addresses) => {
          if (err) return callback(err, '', 0);
          const list = addresses as dns.LookupAddress[];
          if (!allowPrivate && list.some((a) => isPrivateAddress(a.address))) {
            return callback(new TranslatableError('errors.outbound.privateAddress'), '', 0);
          }
          if ((options as { all?: boolean }).all)
            return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
          callback(null, list[0]!.address, list[0]!.family);
        });
      },
    },
  });
}

async function readLimited(res: Response, maxBytes: number): Promise<Buffer> {
  const declared = Number(res.headers.get('content-length'));
  if (declared && declared > maxBytes) throw new TranslatableError('errors.outbound.tooLarge');
  if (!res.body) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let total = 0;
  for await (const chunk of res.body) {
    total += chunk.byteLength;
    if (total > maxBytes) throw new TranslatableError('errors.outbound.tooLarge');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Creates the function for outbound requests with the given protections. */
export function createFetcher(options: OutboundOptions): Fetcher {
  const agent = createAgent(options.allowPrivate);
  return async (raw, opts = {}) => {
    let url = checkUrl(raw, options.allowPrivate);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      let res: Response;
      try {
        res = await undiciFetch(url, {
          dispatcher: agent,
          redirect: 'manual',
          signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
          headers: {
            accept: opts.accept ?? options.accept ?? '*/*',
            'user-agent': 'LookAtMe-DS/1.0 (+digital signage)',
          },
        });
      } catch (err) {
        const cause = (err as { cause?: Error }).cause;
        if (cause instanceof TranslatableError) {
          throw new AppError('VALIDATION_ERROR', cause.key, undefined, cause.params);
        }
        throw new AppError('VALIDATION_ERROR', 'errors.outbound.unreachable', undefined, {
          host: url.host,
          reason: cause?.message ?? (err as Error).message,
        });
      }
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        await res.body?.cancel();
        url = checkUrl(new URL(res.headers.get('location')!, url).toString(), options.allowPrivate);
        continue;
      }
      const bytes = await readLimited(res, opts.maxBytes ?? options.maxBytes ?? 5 * 1024 * 1024);
      return {
        status: res.status,
        url: url.toString(),
        headers: res.headers as unknown as Headers,
        body: bytes.toString('utf8'),
        bytes,
      };
    }
    throw new AppError('VALIDATION_ERROR', 'errors.outbound.tooManyRedirects');
  };
}
