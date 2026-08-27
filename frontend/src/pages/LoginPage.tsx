import { FormEvent, useState } from "react";
import { ArrowRight, Building2, LockKeyhole, ShieldCheck } from "lucide-react";

interface LoginPageProps {
  onLogin: (username: string, password: string) => Promise<void>;
  error: string;
  loading: boolean;
}

export function LoginPage({ onLogin, error, loading }: LoginPageProps) {
  const [username, setUsername] = useState("neiqin");
  const [password, setPassword] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await onLogin(username.trim(), password);
  }

  return (
    <main className="login-layout">
      <section className="login-brand" aria-label="产品标识">
        <div className="brand-mark" aria-hidden="true">
          <Building2 />
        </div>
        <div>
          <p className="login-brand__company">中徽生态环境有限公司</p>
          <h1>投标作业台</h1>
          <p className="login-brand__edition">AI AGENT · 内网版</p>
        </div>
        <div className="login-status-line">
          <span />
          <p>安全域运行中</p>
        </div>
      </section>

      <section className="login-form-zone">
        <form className="login-form" onSubmit={handleSubmit}>
          <div className="login-form__heading">
            <ShieldCheck aria-hidden="true" />
            <div>
              <p>身份核验</p>
              <h2>进入工作台</h2>
            </div>
          </div>
          <label htmlFor="username">账号</label>
          <input
            id="username"
            name="username"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
          />
          <label htmlFor="password">密码</label>
          <div className="password-field">
            <LockKeyhole aria-hidden="true" />
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </div>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <button className="button button--primary login-submit" type="submit" disabled={loading}>
            <span>{loading ? "正在验证" : "进入工作台"}</span>
            <ArrowRight aria-hidden="true" />
          </button>
        </form>
      </section>
    </main>
  );
}
