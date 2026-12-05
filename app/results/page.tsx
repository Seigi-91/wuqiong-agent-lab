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
        <p style={{ fontSize: 15, color: 'var(--muted)' }}>结果待发布：评审仍在进行，最终榜单将在比赛结束后公开。</p>
      ) : results.length === 0 ? (
        <p style={{ fontSize: 15, color: 'var(--muted)' }}>结果已发布，但暂无可展示的成绩快照。</p>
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
