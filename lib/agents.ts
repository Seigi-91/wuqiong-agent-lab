import { isDemo } from './config';
import { executeDify, usesDify } from './dify';
export type AgentInput = { query:string; userId:string; conversation:string; track:string; signal:AbortSignal; projectId?:string };
export async function executeAgent(input:AgentInput): Promise<{text:string;conversation:string}> {
  if(usesDify(input.projectId)) return executeDify(input);
  if(isDemo()) {
    await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(resolve,700);
      input.signal.addEventListener('abort',()=>{clearTimeout(timer);reject(input.signal.reason);},{once:true});
    });
    if(input.query.includes('/fail')) throw new Error('SIMULATED_FAILURE');
    if(input.query.includes('/timeout')) await new Promise<void>((_,reject)=>input.signal.addEventListener('abort',()=>reject(input.signal.reason),{once:true}));
    const intros:Record<string,string>={
      learn:'建议先把困惑拆成：已理解的前提、卡住的步骤、可以验证的小例子。尝试手算一个最小案例，再用不同输入检查是否理解，并对照课程章节确认术语。',
      life:'请逐项核对原文中的适用对象、截止时间、提交材料和地点。缺失的日期或要求应标记为“待确认”，不要推断补全。',
    };
    return {text:`【规则演示 · 非真实 AI 回答】\n\n你的任务：${input.query}\n\n${intros[input.track] || intros.life}\n\n核对清单\n1. 输入是否包含完成任务的必要信息？\n2. 输出是否与原始信息一致？\n3. 下一步行动是否清晰且可执行？\n\n这是用于验证平台流程的固定规则输出。接入真实服务后才能评估智能体能力。`,conversation:input.conversation || crypto.randomUUID()};
  }
  throw new Error('DIFY_NOT_CONFIGURED');
}
