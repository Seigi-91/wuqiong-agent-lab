export const tracks = [
  {
    id: 'learn',
    name: '问学',
    label: '数理与 AI 学习伙伴',
    icon: '◇',
    color: 'blue',
    desc: '从一个没弄懂的概念出发，找到属于你的学习路径。',
    task: '请解释一个你最近遇到的学习卡点，并核对回答是否帮助你理解。',
    courses: ['数学分析', '高等代数 / 线性代数', '离散数学', '概率统计', '大学物理', '人工智能导论'],
    reviewFocus: '学科准确性、认知引导、书院课程衔接、可验证性',
  },
  {
    id: 'life',
    name: '知行',
    label: '校园事务与生活协同',
    icon: '↗',
    color: 'orange',
    desc: '把繁琐留给智能体，把时间还给更重要的事。',
    task: '粘贴一份虚构通知，检查输出中的日期、对象、材料是否准确。',
    courses: ['书院事务流程', '学业与学籍办理', '校园服务规范'],
    reviewFocus: '信息准确性、流程完整性、隐私与合规、可复用性',
  },
] as const;
export type TrackId = (typeof tracks)[number]['id'];
export type User = { id: string; name: string; role: 'student' | 'admin' | 'judge' };
export type Project = { runtime?:string; external_url?:string; login_requirement?:string; external_version?:string; link_checked_by?:string; link_checked_at?:string; bot_id?:string; id: string; team_id: string; track: string; published_version: string | null; paused: boolean; team_name?: string; version_id: string; title: string; summary: string; scenario: string; example: string; limitations: string; sources: string; status: string; number: number; feedback?: string; frozen?: boolean; review_version?: string; review_count?: number; workflow?: import('./workflow').WorkflowSummary | null };
export const demoUsers: User[] = [
  { id: 'student-a', name: '林同学', role: 'student' },
  { id: 'student-b', name: '陈同学', role: 'student' },
  { id: 'reviewer', name: '体验评审员', role: 'student' },
  { id: 'judge-learn', name: '周评委（数理）', role: 'judge' },
  { id: 'judge-life', name: '许评委（知行）', role: 'judge' },
  { id: 'admin', name: '赛事管理员', role: 'admin' },
];
export const trackIds = tracks.map(t => t.id) as [TrackId, ...TrackId[]];
