export function validateAgentVerseUrl(value: string): string {
  let url: URL;
  try { url = new URL(value.trim()); } catch { throw new Error('请输入有效的 AgentVerse HTTPS 体验链接'); }
  let decodedPath: string;
  try { decodedPath = decodeURIComponent(url.pathname); } catch { throw new Error('链接路径编码无效'); }
  const segments = decodedPath.split('/').filter(Boolean);
  if (url.protocol !== 'https:' || url.hostname !== 'www.xiaoda.tsinghua.edu.cn' || url.username || url.password || url.port || url.hash ||
      !segments.length || ['console','login','logout','space','auth','admin'].includes(segments[0].toLowerCase()) ||
      /%(?:2f|5c|2e)|\\/i.test(url.pathname) ||
      [...url.searchParams.keys()].some(key => /key|token|secret|password|cookie|auth|code/i.test(key))) {
    throw new Error('仅接受 www.xiaoda.tsinghua.edu.cn 的 HTTPS 作品体验链接；不接受控制台、登录、工作空间地址或含密钥的链接');
  }
  return url.href;
}
