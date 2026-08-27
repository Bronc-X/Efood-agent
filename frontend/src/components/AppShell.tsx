import type { ReactNode } from "react";
import type { Role, User } from "../types";
import {
  Archive,
  Bot,
  Building2,
  FileSearch,
  LayoutDashboard,
  LogOut,
  ScrollText,
} from "lucide-react";

export type PageKey = "dashboard" | "opportunities" | "evidence" | "operations" | "audit";

const navigation: Array<{
  key: PageKey;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: Role[];
}> = [
  { key: "evidence", label: "企业资料", icon: Archive },
  { key: "opportunities", label: "机会中心", icon: FileSearch },
  { key: "dashboard", label: "作业台", icon: LayoutDashboard },
  { key: "operations", label: "Agent 运行", icon: Bot },
  { key: "audit", label: "审计记录", icon: ScrollText, roles: ["manager", "admin"] },
];

export function AppShell({
  user,
  currentPage,
  onNavigate,
  onLogout,
  children,
}: {
  user: User;
  currentPage: PageKey;
  onNavigate: (page: PageKey) => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  const availableNavigation = navigation.filter(
    (item) => !item.roles || item.roles.includes(user.role),
  );
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand" aria-label="中徽生态环境有限公司">
          <div className="sidebar-brand__mark"><Building2 aria-hidden="true" /></div>
          <div className="sidebar-brand__copy"><strong>中徽</strong><span>生态环境有限公司</span></div>
        </div>
        <nav aria-label="主导航">
          {availableNavigation.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              className={currentPage === key ? "nav-item is-active" : "nav-item"}
              onClick={() => onNavigate(key)}
              aria-current={currentPage === key ? "page" : undefined}
            >
              <Icon aria-hidden="true" /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-user">
          <div className="avatar">{user.full_name.slice(0, 1)}</div>
          <div><strong>{user.full_name}</strong><span>{roleLabel(user.role)}</span></div>
          <button className="icon-button icon-button--dark" type="button" onClick={onLogout} aria-label="退出登录">
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </aside>
      <div className="mobile-bar">
        <div className="sidebar-brand" aria-label="中徽生态环境有限公司">
          <Building2 aria-hidden="true" />
          <div className="sidebar-brand__copy"><strong>中徽</strong><span>生态环境有限公司</span></div>
        </div>
        <button className="icon-button" type="button" onClick={onLogout} aria-label="退出登录"><LogOut aria-hidden="true" /></button>
      </div>
      <div className="app-content">{children}</div>
      <nav className="mobile-navigation" aria-label="移动端导航">
        {availableNavigation.map(({ key, label, icon: Icon }) => (
          <button key={key} type="button" className={currentPage === key ? "is-active" : ""} onClick={() => onNavigate(key)} aria-label={label}>
            <Icon aria-hidden="true" /><span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function roleLabel(role: Role) {
  return { collector: "标书内勤", manager: "部门负责人", writer: "标书编制", admin: "系统管理员" }[role];
}
