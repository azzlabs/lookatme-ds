import {
  widgetDataSource,
  type FeedData,
  type WidgetProps,
  type WordPressData,
  type WordPressPost,
} from '@lookatme/shared';
import { useEffect, useState, type CSSProperties } from 'react';
import { QrCodeSvg, type WidgetComponentProps } from './basic.js';
import { Ticker, WidgetBox, WidgetMessage } from './common.js';
import { wordpressPosts } from './layout.js';
import { useBoxSize, useRenderEnv, useWidgetData } from './state.js';
import { locale, t } from '../../lib/i18n.js';

const shortDate = (iso: string | null, tz: string) =>
  iso
    ? new Intl.DateTimeFormat(locale(), { timeZone: tz, day: 'numeric', month: 'long' }).format(
        Date.parse(iso),
      )
    : '';

const clamp = (lines: number): CSSProperties => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
});

/** Index that advances every `ms` (internal rotation when the widget is not expanded). */
function useRotation(count: number, ms: number, active: boolean): number {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!active || count < 2) return;
    const t = setInterval(() => setI((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [count, ms, active]);
  return count ? i % count : 0;
}

// ── RSS / Atom ──────────────────────────────────────────────────────────────

export function FeedWidget({ props, active }: WidgetComponentProps<WidgetProps<'feed'>>) {
  const { timezone } = useRenderEnv();
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const env = useWidgetData(widgetDataSource({ widget: 'feed', props }));
  const data = env?.data as FeedData | null | undefined;
  const items = data?.items.slice(0, props.maxItems) ?? [];
  const index = useRotation(items.length, props.rotateMs, active && props.mode === 'rotate');

  if (!props.url) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage text={t('widgetRender.enterFeed')} size={h * 0.08} />
      </WidgetBox>
    );
  }
  if (!items.length) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage
          text={
            env?.error
              ? t('widgetRender.newsUnavailable')
              : env
                ? t('widgetRender.noNews')
                : t('common.loading')
          }
          size={h * 0.08}
        />
      </WidgetBox>
    );
  }

  if (props.mode === 'ticker') {
    const text = items
      .map((i) =>
        props.showDate && i.date ? `${shortDate(i.date, timezone)} — ${i.title}` : i.title,
      )
      .join('   •   ');
    return (
      <WidgetBox style={props} boxRef={ref}>
        <div style={{ display: 'flex', alignItems: 'center', width: '100%', gap: h * 0.3 }}>
          {props.title && (
            <strong
              style={{
                fontSize: h * 0.45 * props.scale,
                whiteSpace: 'nowrap',
                paddingLeft: h * 0.3,
              }}
            >
              {props.title}
            </strong>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <Ticker
              text={text}
              fontSize={h * 0.5 * props.scale}
              speed={props.tickerSpeed}
              active={active}
            />
          </div>
        </div>
      </WidgetBox>
    );
  }

  const fs = Math.min(h, w * 0.6) * 0.045 * props.scale;
  const pad = fs * 1.2;

  if (props.mode === 'rotate') {
    const it = items[index]!;
    return (
      <WidgetBox style={props} boxRef={ref} extra={{ alignItems: 'stretch', padding: pad }}>
        <div
          key={index}
          style={{
            display: 'flex',
            gap: pad,
            alignItems: 'center',
            height: '100%',
            animation: 'lamfade 600ms ease',
          }}
        >
          <style>{'@keyframes lamfade{from{opacity:0}to{opacity:1}}'}</style>
          {props.showImage && it.image && (
            <img
              src={it.image}
              alt=""
              style={{ width: '40%', height: '100%', objectFit: 'cover', borderRadius: fs * 0.4 }}
            />
          )}
          <div style={{ flex: 1, textAlign: props.align }}>
            {props.title && (
              <div
                style={{
                  fontSize: fs * 0.9,
                  opacity: 0.75,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                }}
              >
                {props.title}
              </div>
            )}
            <div
              style={{ fontSize: fs * 2, fontWeight: 800, margin: `${fs * 0.4}px 0`, ...clamp(3) }}
            >
              {it.title}
            </div>
            {props.showDate && it.date && (
              <div style={{ fontSize: fs * 0.9, opacity: 0.75 }}>
                {shortDate(it.date, timezone)}
              </div>
            )}
            {it.summary && (
              <div style={{ fontSize: fs * 1.15, marginTop: fs * 0.5, ...clamp(4) }}>
                {it.summary}
              </div>
            )}
          </div>
        </div>
      </WidgetBox>
    );
  }

  return (
    <WidgetBox
      style={props}
      boxRef={ref}
      extra={{ justifyContent: 'flex-start', alignItems: 'stretch', padding: pad }}
    >
      {props.title && (
        <div
          style={{
            fontSize: fs * 1.6,
            fontWeight: 800,
            marginBottom: fs * 0.6,
            textAlign: props.align,
          }}
        >
          {props.title}
        </div>
      )}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: fs * 0.8,
          overflow: 'hidden',
          flex: 1,
        }}
      >
        {items.map((it, i) => (
          <div
            key={i}
            style={{ display: 'flex', gap: fs * 0.8, alignItems: 'center', textAlign: 'left' }}
          >
            {props.showImage && it.image && (
              <img
                src={it.image}
                alt=""
                style={{
                  width: fs * 5,
                  height: fs * 3.4,
                  objectFit: 'cover',
                  borderRadius: fs * 0.3,
                  flexShrink: 0,
                }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: fs * 1.25, fontWeight: 700, ...clamp(2) }}>{it.title}</div>
              {props.showDate && it.date && (
                <div style={{ fontSize: fs * 0.85, opacity: 0.75 }}>
                  {shortDate(it.date, timezone)}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </WidgetBox>
  );
}

// ── WordPress ───────────────────────────────────────────────────────────────

/** Image best suited to the requested width among the available sizes. */
function bestImage(post: WordPressPost, width: number): string | null {
  const img = post.image;
  if (!img) return null;
  const order =
    width < 400
      ? ['medium', 'medium_large', 'large']
      : width < 1100
        ? ['large', 'medium_large', '1536x1536']
        : ['1536x1536', '2048x2048', 'large'];
  for (const k of order) if (img.sizes[k]) return img.sizes[k]!;
  return img.url;
}

export function WordPressWidget({ props, active }: WidgetComponentProps<WidgetProps<'wordpress'>>) {
  const { timezone } = useRenderEnv();
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const env = useWidgetData(widgetDataSource({ widget: 'wordpress', props }));
  const data = env?.data as WordPressData | null | undefined;
  const posts = data ? wordpressPosts(props, data) : [];
  const expanded = props.postIndex !== null;
  const rotating = useRotation(
    posts.length,
    props.rotateMs,
    active && !expanded && props.mode !== 'list',
  );
  const fs = Math.min(h, w * 0.6) * 0.045 * props.scale;

  if (!props.siteUrl) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage text={t('widgetRender.enterWordpress')} size={h * 0.06} />
      </WidgetBox>
    );
  }
  if (!posts.length) {
    return (
      <WidgetBox style={props} boxRef={ref}>
        <WidgetMessage
          text={
            env?.error
              ? t('widgetRender.postsUnavailable')
              : env
                ? t('widgetRender.noPosts')
                : t('widgetRender.postsLoading')
          }
          size={h * 0.06}
        />
      </WidgetBox>
    );
  }

  if (props.mode === 'list') {
    const pad = fs * 1.2;
    const cards = props.layout === 'cards';
    return (
      <WidgetBox
        style={props}
        boxRef={ref}
        extra={{ justifyContent: 'flex-start', alignItems: 'stretch', padding: pad }}
      >
        {props.title && (
          <div
            style={{
              fontSize: fs * 1.7,
              fontWeight: 800,
              marginBottom: fs * 0.8,
              textAlign: props.align,
            }}
          >
            {props.title}
          </div>
        )}
        <div
          style={{
            flex: 1,
            overflow: 'hidden',
            display: cards ? 'grid' : 'flex',
            flexDirection: 'column',
            gridTemplateColumns: cards
              ? `repeat(${Math.min(posts.length, w > h ? 3 : 2)}, 1fr)`
              : undefined,
            gap: fs * 0.9,
            textAlign: 'left',
          }}
        >
          {posts.map((p) => {
            const img = props.showImage ? bestImage(p, cards ? w / 3 : fs * 8) : null;
            return (
              <div
                key={p.id}
                style={{
                  display: 'flex',
                  flexDirection: cards ? 'column' : 'row',
                  gap: fs * 0.7,
                  minHeight: 0,
                }}
              >
                {img && (
                  <img
                    src={img}
                    alt=""
                    style={{
                      width: cards ? '100%' : fs * 6.5,
                      height: cards ? fs * 8 : fs * 4.2,
                      objectFit: 'cover',
                      borderRadius: fs * 0.35,
                      flexShrink: 0,
                    }}
                  />
                )}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: fs * 1.3, fontWeight: 700, ...clamp(2) }}>{p.title}</div>
                  {props.showDate && (
                    <div style={{ fontSize: fs * 0.85, opacity: 0.75 }}>
                      {shortDate(p.date, timezone)}
                    </div>
                  )}
                  {props.showExcerpt && (
                    <div
                      style={{
                        fontSize: fs * 0.95,
                        marginTop: fs * 0.2,
                        opacity: 0.9,
                        ...clamp(2),
                      }}
                    >
                      {p.excerpt}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </WidgetBox>
    );
  }

  const post = posts[(expanded ? props.postIndex! : rotating) % posts.length]!;
  const qrOf = (size: number) =>
    props.showQr && post.link ? (
      <QrCodeSvg value={post.link} dark="#000000" light="#ffffff" size={size} />
    ) : null;
  const qr = qrOf(fs * 6);
  const date = props.showDate ? shortDate(post.date, timezone) : '';

  // Full-screen image (or post if the image is missing and the fallback allows it).
  if (props.mode === 'image' && post.image) {
    return (
      <WidgetBox
        style={props}
        boxRef={ref}
        extra={{ background: props.background === 'transparent' ? '#000' : props.background }}
      >
        <img
          key={post.id}
          src={bestImage(post, w) ?? ''}
          alt={post.image.alt}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: props.fit,
          }}
        />
        {props.showTitle && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              padding: `${fs * 4}px ${fs * 1.6}px ${fs * 1.4}px`,
              background: 'linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0))',
              textAlign: props.align,
              color: props.color,
            }}
          >
            <div style={{ fontSize: fs * 2.2, fontWeight: 800, ...clamp(2) }}>{post.title}</div>
            {date && <div style={{ fontSize: fs, opacity: 0.85, marginTop: fs * 0.3 }}>{date}</div>}
          </div>
        )}
        {qr && <div style={{ position: 'absolute', top: fs, right: fs }}>{qr}</div>}
      </WidgetBox>
    );
  }

  // Post: image and text.
  const img = bestImage(post, w * 0.5);
  // In vertical boxes the side image moves to the top.
  const pos = !img
    ? 'none'
    : h > w && (props.imagePosition === 'left' || props.imagePosition === 'right')
      ? 'top'
      : props.imagePosition;
  const text = props.textSource === 'content' ? post.content : post.excerpt;
  const meta = [date, props.showAuthor ? post.author : null].filter(Boolean).join(' · ');

  // Layout on the text box: whole lines, never cut in half.
  const side = pos === 'left' || pos === 'right';
  const bodyW = side ? w / 2 : w;
  const bodyH = pos === 'top' ? h * 0.55 : h;
  const afs = Math.min(bodyH * 0.042, bodyW * 0.05) * props.scale;
  const pad = afs * 1.4;
  const innerW = Math.max(bodyW - pad * 2, 1);
  const titleFs = afs * 1.9;
  const titleLines = Math.min(3, Math.ceil((post.title.length * titleFs * 0.55) / innerW) || 1);
  const qrSize = afs * 5;
  const articleQr = qrOf(qrSize);
  const used =
    (post.categories[0] ? afs * 0.85 * 1.2 : 0) +
    titleLines * titleFs * 1.15 +
    afs * 0.8 +
    (meta ? afs * 0.9 * 1.2 : 0) +
    afs * 0.8 +
    (articleQr ? qrSize + afs : 0);
  const textFs = afs * 1.05;
  const textLines = Math.max(
    0,
    Math.min(10, Math.floor((bodyH - pad * 2 - used) / (textFs * 1.4))),
  );
  const keep: CSSProperties = { flexShrink: 0 };

  const body = (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        padding: pad,
        overflow: 'hidden',
        textAlign: props.align,
      }}
    >
      {post.categories[0] && (
        <div
          style={{
            ...keep,
            fontSize: afs * 0.85,
            lineHeight: 1.2,
            opacity: 0.75,
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
          }}
        >
          {post.categories[0]}
        </div>
      )}
      <div
        style={{
          ...keep,
          fontSize: titleFs,
          fontWeight: 800,
          margin: `${afs * 0.4}px 0`,
          ...clamp(3),
        }}
      >
        {post.title}
      </div>
      {meta && (
        <div style={{ ...keep, fontSize: afs * 0.9, lineHeight: 1.2, opacity: 0.75 }}>{meta}</div>
      )}
      {textLines > 0 && (
        <div
          style={{
            ...keep,
            fontSize: textFs,
            marginTop: afs * 0.8,
            lineHeight: 1.4,
            ...clamp(textLines),
          }}
        >
          {text}
        </div>
      )}
      {articleQr && (
        <div
          style={{
            ...keep,
            marginTop: afs,
            alignSelf:
              props.align === 'right'
                ? 'flex-end'
                : props.align === 'center'
                  ? 'center'
                  : 'flex-start',
          }}
        >
          {articleQr}
        </div>
      )}
    </div>
  );
  const image = img && pos !== 'background' && (
    <img
      src={img}
      alt={post.image?.alt ?? ''}
      style={{
        objectFit: 'cover',
        width: pos === 'top' ? '100%' : '50%',
        height: pos === 'top' ? '45%' : '100%',
      }}
    />
  );
  return (
    <WidgetBox
      style={props}
      boxRef={ref}
      extra={{ flexDirection: pos === 'top' ? 'column' : 'row', alignItems: 'stretch' }}
    >
      {pos === 'background' && img && (
        <>
          <img
            src={img}
            alt=""
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'blur(6px) brightness(0.45)',
              transform: 'scale(1.05)',
            }}
          />
          <div style={{ position: 'relative', display: 'flex', flex: 1 }}>{body}</div>
        </>
      )}
      {pos !== 'background' &&
        (pos === 'right' ? (
          <>
            {body}
            {image}
          </>
        ) : (
          <>
            {image}
            {body}
          </>
        ))}
    </WidgetBox>
  );
}
