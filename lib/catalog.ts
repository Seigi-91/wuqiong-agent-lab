export const tracks = [
  { id: 'learn', name: '问学', label: '数理与 AI 学习伙伴', icon: '◇', color: 'blue', desc: '从一个没弄懂的概念出发，找到属于你的学习路径。', task: '请解释一个你最近遇到的学习卡点，并核对回答是否帮助你理解。' },
  { id: 'research', name: '探研', label: 'AI + X 科研与项目', icon: '✳', color: 'purple', desc: '把好奇心变成问题，把问题变成可以执行的实验。', task: '描述你的研究兴趣与基础，核对建议是否可执行、是否有来源。' },
  { id: 'life', name: '知行', label: '校园事务与生活协同', icon: '↗', color: 'orange', desc: '把繁琐留给智能体，把时间还给更重要的事。', task: '粘贴一份虚构通知，检查输出中的日期、对象、材料是否准确。' },
  { id: 'collab', name: '共创', label: '从游与书院协作', icon: '⌘', color: 'green', desc: '让兴趣遇见伙伴，让一个人的想法成为一群人的行动。', task: '填写虚构的项目目标、技能和时间，核对协作建议是否合理。' },
] as const;
export type User = { id: string; name: string; role: 'student' | 'admin' };
export type Project = { runtime?:string; external_url?:string; login_requirement?:string; external_version?:string; link_checked_by?:string; link_checked_at?:string; id: string; team_id: string; track: string; published_version: string | null; paused: boolean; team_name?: string; version_id: string; title: string; summary: string; scenario: string; example: string; limitations: string; sources: string; status: string; number: number; feedback?: string; frozen?: boolean; review_version?: string; review_count?: number; workflow?: import('./workflow').WorkflowSummary | null };
export const demoUsers: User[] = [
  { id: 'student-a', name: '林同学', role: 'student' },
  { id: 'student-b', name: '陈同学', role: 'student' },
  { id: 'reviewer', name: '体验评审员', role: 'student' },
  { id: 'admin', name: '赛事管理员', role: 'admin' },
];
