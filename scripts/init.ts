import { db } from '../lib/db';
const d=await db();
const users=await d.query('SELECT id,name,role FROM users');
console.log('数据库初始化完成；演示身份：',users.rows);
await d.close();
