import { publicResults } from '@/lib/data';

const trackName: Record<string, string> = { learn: '问学', research: '探研', life: '知行', collab: '共创' };

export default async function Results() {
  const { published, results } = await publicResults();
  return (
    <section className="wrap page-section">
      <div className="eyebrow muted">FINAL RESULTS</div>
      <h1 className="page-title">赛事榜单</h1>
      <p className="page-desc">评审结束并由管理员发布后，按不可变快照公布最终排名；评审期不展示成绩。</p>
      {!published ? (
        <div className="empty">
          <span className="empty-symbol" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 21h8M12 17v4" />
              <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
              <path d="M17 5h3v3a3 3 0 0 1-3 3M7 5H4v3a3 3 0 0 0 3 3" />
            </svg>
          </span>
          <h3>结果待发布</h3>
          <p>评审仍在进行，最终榜单将在比赛结束后按不可变快照统一公布。</p>
        </div>
      ) : results.length === 0 ? (
        <div className="empty">
          <h3>暂无可展示的成绩</h3>
          <p>结果已发布，但当前快照没有可用成绩。</p>
        </div>
      ) : (
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>排名</th><th>作品</th><th>赛道</th><th>有效样本</th><th>总分</th></tr>
            </thead>
            <tbody>
              {results.map((r, i) => (
                <tr key={r.id}>
                  <td>{i + 1}</td>
                  <td>{r.title}</td>
                  <td>{trackName[r.track] || r.track}</td>
                  <td>{r.n}</td>
                  <td>{r.total === null ? '待评' : r.total.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
