import { demoUsers } from '@/lib/catalog';
import { Login } from '@/components/login';
export default function LoginPage() {return <section className="wrap page-section narrow"><div className="eyebrow muted">WELCOME TO THE LAB</div><h1 className="page-title">换个身份，开始探索</h1><p className="page-desc">以下均为合成演示账号，仅用于本机开发。正式身份认证待接入。</p><Login users={demoUsers}/></section>;}
