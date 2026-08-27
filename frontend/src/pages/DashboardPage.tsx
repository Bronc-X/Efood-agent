import { useState } from "react";
import {
  Archive,
  BriefcaseBusiness,
  CheckCheck,
  Clock3,
  CalendarClock,
  HardHat,
  FolderKanban,
  Radar,
  X,
} from "lucide-react";
import type { DashboardBucketKey, DashboardData, Opportunity } from "../types";
import { OpportunityTable } from "../components/OpportunityTable";

const METRICS: Array<{
  key: DashboardBucketKey;
  label: string;
  description: string;
  icon: typeof Radar;
  tone: string;
}> = [
  { key: "discovered", label: "发现机会", description: "检索 Agent 搜索到的全部招标公告", icon: Radar, tone: "ink" },
  { key: "followable", label: "可跟进项目", description: "已人工决定适合中徽投标", icon: BriefcaseBusiness, tone: "green" },
  { key: "pending", label: "待处理事项", description: "已决定投标，等待材料确定", icon: Clock3, tone: "amber" },
  { key: "processing", label: "处理中", description: "已递交，等待投标过程或结果", icon: FolderKanban, tone: "blue" },
  { key: "submitted", label: "已投项目", description: "已生成标书并完成投标的项目", icon: CheckCheck, tone: "green" },
  { key: "due_pending", label: "临近截止与待办机会", description: "按投标截止时间排列的当前重点项目", icon: CalendarClock, tone: "amber" },
  { key: "maintenance", label: "后期运维项目", description: "已中标并进入履约、养护或运维跟踪", icon: HardHat, tone: "blue" },
  { key: "archived", label: "存档", description: "不投、已中标或未中标的归档项目", icon: Archive, tone: "ink" },
];

export function DashboardPage({
  data,
  onSelect,
}: {
  data: DashboardData;
  onSelect: (opportunity: Opportunity) => void;
}) {
  const [openBucket, setOpenBucket] = useState<DashboardBucketKey | null>(null);
  const selectedMetric = METRICS.find((metric) => metric.key === openBucket);

  return (
    <main className="workspace-page">
      <header className="page-heading page-heading--dashboard">
        <div>
          <p className="page-kicker">{formatToday()}</p>
          <h1>今日作业</h1>
        </div>
        <div className="operator-line">
          <span>{roleLabel(data.current_user.role)}</span>
          <strong>{data.current_user.full_name}</strong>
        </div>
      </header>

      <section className="metric-ledger" aria-label="今日作业分类">
        {METRICS.map(({ key, label, description, icon: Icon, tone }, index) => (
          <button
            className={`metric-ledger__item metric-ledger__item--${tone}`}
            key={key}
            type="button"
            onClick={() => setOpenBucket(key)}
            aria-label={`${label} ${data.counts[key]} 项，查看详情`}
          >
            <span className="metric-ledger__index">{String(index + 1).padStart(2, "0")}</span>
            <Icon aria-hidden="true" />
            <span className="metric-ledger__copy"><span>{label}</span><small>{description}</small></span>
            <strong>{data.counts[key]}</strong>
          </button>
        ))}
      </section>

      {openBucket && selectedMetric ? (
        <div className="dialog-backdrop" role="presentation">
          <section className="action-dialog action-dialog--work-bucket" role="dialog" aria-modal="true" aria-labelledby="bucket-title">
            <header>
              <div><span>{selectedMetric.description}</span><h2 id="bucket-title">{selectedMetric.label}</h2></div>
              <button className="icon-button" type="button" onClick={() => setOpenBucket(null)} aria-label="关闭"><X aria-hidden="true" /></button>
            </header>
            <div className="work-bucket-dialog__body">
              <OpportunityTable
                opportunities={data.work_buckets[openBucket]}
                onSelect={(item) => { setOpenBucket(null); onSelect(item); }}
              />
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function formatToday() {
  return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" }).format(new Date());
}

function roleLabel(role: string) {
  return { collector: "标书内勤", manager: "部门负责人", writer: "标书编制", admin: "系统管理" }[role] ?? role;
}
