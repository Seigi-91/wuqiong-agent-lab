'use client';
export default function ErrorPage({reset}:{reset:()=>void}) {return <section className="wrap page-section empty"><h1>暂时没能完成加载</h1><p>请检查本地配置或稍后重试。原有数据不会因此清除。</p><button className="button primary" onClick={reset}>重新加载</button></section>;}
