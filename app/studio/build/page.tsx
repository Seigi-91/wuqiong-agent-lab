import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

export default function BuildGuide() {
  return <section className="wrap page-section">
    <Link className="back-link" href="/studio">← 返回创作工作台</Link>
    <div className="eyebrow muted">BUILD WITH AGENTVERSE</div>
    <h1 className="page-title">从一个问题，搭建你的智能体。</h1>
    <p className="page-desc">在 AgentVerse 完成智能体创作，在无穹平台管理作品、展示和参赛流程。</p>
    <div className="info-box"><strong>当前支持外部创作入口</strong><p>下方链接在新标签页打开清小搭共创平台，需要使用你自己的校内身份。本站不会接收你的清华密码，也不会自动读取或同步外部应用。</p></div>
    <div className="button-row">
      <a className="button primary" href="https://www.xiaoda.tsinghua.edu.cn/console/build" target="_blank" rel="noopener noreferrer">打开 AgentVerse 构建 <ArrowUpRight size={16}/></a>
      <a className="button secondary" href="https://www.xiaoda.tsinghua.edu.cn/console/filelib" target="_blank" rel="noopener noreferrer">管理知识库 <ArrowUpRight size={16}/></a>
      <a className="button secondary" href="https://tsinghuanlp.feishu.cn/wiki/JHnYwzskJisDsmk5QXbca3efnLf" target="_blank" rel="noopener noreferrer">平台帮助文档 <ArrowUpRight size={16}/></a>
    </div>
    <div className="editor-panel">
      <h2>建议的创作步骤</h2>
      <ol>
        <li><strong>明确任务。</strong>先选一个小问题，准备三组示例输入和预期结果。</li>
        <li><strong>准备资料。</strong>需要资料支撑时，在知识库中整理有权使用的文档或问答；不要上传他人的个人信息。</li>
        <li><strong>构建与调试。</strong>进入“构建”，按平台实际提供的选项配置角色指令、模型和知识检索。配置方式以平台帮助为准。</li>
        <li><strong>测试边界。</strong>分别测试正常问题、资料不足的问题和无关问题，记录错误与改进。</li>
        <li><strong>检查发布方式。</strong>查看应用是否提供分享链接、应用 ID 或 API 文档。可用能力以你的账号权限为准。</li>
        <li><strong>返回提交。</strong>在本站新建作品，填写名称、用途、示例、能力边界与资料授权。体验方式选择“AgentVerse 外部体验链接”，填写体验链接、登录要求和外部版本标识，提交审核。不要填写密钥。</li>
      </ol>
      <Link className="button dark" href="/studio">返回填写作品 →</Link>
    </div>
    <div className="info-box"><h3>站内对话的接入状态</h3><p>已支持体验链接提交、管理员审核、作品广场展示与返回评分。体验在 AgentVerse 新标签页进行，评价先由管理员复核，不自动读取外部对话。现有 Dify 联调独立保留。</p><p>使用该链接流程无需 API Key。本站固定的是提交资料与链接，不是外部应用配置；跳转记录不作为对话已完成的证明。</p></div>
  </section>;
}
