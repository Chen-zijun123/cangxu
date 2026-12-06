export function ZhihuLink({ url }: { url?: string | null }) {
  if (!url || !/^https?:\/\//.test(url)) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="zhihu-link text-sm underline underline-offset-4">
      在知乎查看
    </a>
  );
}
