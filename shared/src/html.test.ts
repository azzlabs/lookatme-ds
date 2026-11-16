import { describe, expect, it } from 'vitest';
import { htmlToText, sanitizeHtml } from './html.js';

describe('sanitizeHtml', () => {
  it('tiene la formattazione ammessa e normalizza le varianti', () => {
    expect(sanitizeHtml('<p><strong>Ciao</strong> <em>a</em> <u>tutti</u><br/></p>')).toBe(
      '<p><b>Ciao</b> <i>a</i> <u>tutti</u><br></p>',
    );
    expect(sanitizeHtml('<ul><li>uno</li><li>due</li></ul>')).toBe(
      '<ul><li>uno</li><li>due</li></ul>',
    );
  });

  it('toglie attributi, eventi e stili', () => {
    expect(sanitizeHtml('<b onclick="x()" style="color:red">a</b>')).toBe('<b>a</b>');
    expect(sanitizeHtml('<div class="x" id="y">a</div>')).toBe('<div>a</div>');
    expect(sanitizeHtml('<img src=x onerror=alert(1)>ok')).toBe('ok');
    expect(sanitizeHtml('<span style="font-weight:bold">a</span>')).toBe('a');
  });

  it('scarta script e stili con il loro contenuto', () => {
    expect(sanitizeHtml('a<script>alert(1)</script>b')).toBe('ab');
    expect(sanitizeHtml('a<style>*{}</style>b<svg><script>x</script></svg>c')).toBe('abc');
    expect(sanitizeHtml('a<SCRIPT src=x></SCRIPT>b')).toBe('ab');
  });

  it('ammette solo link http(s) e mailto', () => {
    expect(sanitizeHtml('<a href="https://example.com/?a=1&amp;b=2">x</a>')).toBe(
      '<a href="https://example.com/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">x</a>',
    );
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(sanitizeHtml('<a href="java&#x09;script:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(sanitizeHtml('<a href=" &#106;avascript:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(sanitizeHtml("<a href='data:text/html,x'>x</a>")).toBe('<a>x</a>');
    expect(sanitizeHtml('<a href="https://x.it/" onmouseover="y">x</a>')).toContain(
      'href="https://x.it/"',
    );
    expect(sanitizeHtml('<a href="https://x.it/" onmouseover="y">x</a>')).not.toContain(
      'onmouseover',
    );
  });

  it('il testo è sempre escapato, anche con tag malformati', () => {
    expect(sanitizeHtml('1 < 2 > 0')).toBe('1 &lt; 2 &gt; 0');
    expect(sanitizeHtml('<<b>x</b>')).toBe('&lt;<b>x</b>');
    expect(sanitizeHtml('<b title="a>b">x</b>')).toBe('<b>x</b>');
    expect(sanitizeHtml('<!-- <script>alert(1)</script> -->ok')).toBe('ok');
    expect(sanitizeHtml('<img src="x" onerror="alert(1)"')).toBe(
      '&lt;img src="x" onerror="alert(1)"',
    );
    expect(sanitizeHtml('&lt;script&gt; &amp; &nbsp; & x')).toBe(
      '&lt;script&gt; &amp; &nbsp; &amp; x',
    );
  });

  it('chiude i tag aperti e ignora le chiusure orfane', () => {
    expect(sanitizeHtml('<b><i>x')).toBe('<b><i>x</i></b>');
    expect(sanitizeHtml('x</b></div>')).toBe('x');
    expect(sanitizeHtml('<b><i>x</b>y')).toBe('<b><i>x</i></b>y');
  });

  it('htmlToText', () => {
    expect(htmlToText('<p>Ciao <b>mondo</b></p><p>A &amp; B</p>')).toBe('Ciao mondo\nA & B');
  });
});
