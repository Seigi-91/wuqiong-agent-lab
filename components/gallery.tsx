'use client';
import { useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import { tracks, type Project } from '@/lib/catalog';
import { ProjectCard } from './project-card';

export function Gallery({ projects, initial = 'all' }: { projects: Project[]; initial?: string }) {
  const [track, setTrack] = useState(initial);
  const [search, setSearch] = useState('');
  const filtered = projects.filter(p =>
    (track === 'all' || p.track === track) &&
    `${p.title}${p.summary}${p.team_name}`.toLowerCase().includes(search.toLowerCase()),
  );
  return <>
    <div className="filter-bar">
      <div className="filter-tabs" role="group" aria-label="按赛道筛选">
        {[{ id: 'all', name: '全部作品' }, ...tracks].map(t => <button key={t.id} className={track === t.id ? 'selected' : ''} aria-pressed={track === t.id} onClick={() => setTrack(t.id)}>{t.name}</button>)}
      </div>
      <label className="search-box"><Search size={17} /><input aria-label="搜索作品" placeholder="搜索作品、想法或团队…" value={search} onChange={e => setSearch(e.target.value)} /></label>
    </div>
    <div className="list-caption"><span role="status" aria-live="polite">发现 {filtered.length} 件作品</span><span><SlidersHorizontal size={14} /> 评审期间不展示实时排名</span></div>
    {filtered.length ? <div className="project-grid">{filtered.map(p => <ProjectCard key={p.id} project={p} />)}</div> : <div className="empty">还没有找到相关作品，换个关键词试试。</div>}
  </>;
}
