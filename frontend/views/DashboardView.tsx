import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Folder,
  Key,
  Database,
  Server,
  Globe,
  CreditCard,
  User,
  Cloud,
  Box,
  Settings,
  AlertTriangle,
  Calendar,
  Clock,
} from "lucide-react";
import { scanDateAlerts, DateAlert } from "../utils/dateAlerts";
import Sidebar from "../layout/Sidebar";

const typeIcons: Record<string, any> = {
  project: Folder,
  variable: Key,
  database: Database,
  server: Server,
  api: Globe,
  subscription: CreditCard,
  account: User,
  hosting: Cloud,
  custom: Box,
};

export default function DashboardView() {
  const navigate = useNavigate();
  const [stats, setStats] = useState({ workspaces: 0, entities: 0, secrets: 0, relationships: 0 });
  const [dateAlerts, setDateAlerts] = useState<DateAlert[]>([]);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    async function load() {
      const ws = await window.workspaceAPI.list();
      const entities = await window.entityAPI.list();
      // Count only valid relationships (both endpoints still exist)
      const allRels = await window.relationshipAPI.list();
      const entityIds = new Set(entities.map((e: any) => e.id));
      const validRels = allRels.filter((r: any) => entityIds.has(r.source_id) && entityIds.has(r.target_id));
      const rows=await window.entityRowAPI.listByEntityIds(entities.map(e=>e.id));
      const secrets=rows.filter(r=>r.is_secret===1).length;
      setStats({ workspaces: ws.length, entities: entities.length, secrets, relationships: validRels.length });

      const alerts = scanDateAlerts(entities,rows);
      setDateAlerts(alerts.filter((a) => a.status !== "future"));
    }
    const tomorrow=new Date(); tomorrow.setHours(24,0,0,0);
    const refresh=()=>setRefreshKey(k=>k+1);
    const timer=setTimeout(refresh,Math.max(1,tomorrow.getTime()-Date.now()));
    window.addEventListener("focus",refresh);
    load().catch(e=>alert(e.message));
    return ()=>{clearTimeout(timer);window.removeEventListener("focus",refresh)};
  }, [refreshKey]);

  // Refresh stats when navigating back to this tab
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible") setRefreshKey((k) => k + 1);
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, []);

  const statusBadge = (status: DateAlert["status"]) => {
    const styles = {
      expired: "bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400",
      urgent: "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400",
      warning: "bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400",
      future: "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400",
    };
    const labels = { expired: "Expired", urgent: "< 7 days", warning: "< 30 days", future: "Future" };
    return <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${styles[status]}`}>{labels[status]}</span>;
  };

  const cards = [
    { label: "Workspaces", value: stats.workspaces, color: "text-violet-500", icon: Folder },
    { label: "Entities", value: stats.entities, color: "text-blue-500", icon: Box },
    { label: "Secrets", value: stats.secrets, color: "text-amber-500", icon: Key },
    { label: "Relationships", value: stats.relationships, color: "text-emerald-500", icon: LayoutDashboard },
  ];

  return (
    <div className="flex w-full h-full">
      <Sidebar />
      <div className="flex-1 flex flex-col h-full overflow-y-auto p-8">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mb-6">Dashboard</h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-sm text-slate-500 dark:text-slate-400">{card.label}</span>
                  <Icon size={20} className={card.color} />
                </div>
                <div className={`text-3xl font-bold ${card.color}`}>{card.value}</div>
              </div>
            );
          })}
        </div>

        {/* Date Alerts Section */}
        {dateAlerts.length > 0 && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm mb-6">
            <div className="flex items-center gap-2 mb-4">
              <AlertTriangle size={18} className="text-amber-500" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Expiring Soon</h2>
            </div>
            <div className="space-y-2">
              {dateAlerts.slice(0, 10).map((alert) => (
                <div
                  key={`${alert.entityId}-${alert.key}`}
                  onClick={() => navigate("/graph")}
                  className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  <span
                    className="w-3 h-3 rounded-full flex-shrink-0"
                    style={{ backgroundColor: alert.entityColor }}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm text-slate-900 dark:text-slate-100 truncate">
                      {alert.entityName}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {alert.key}: {alert.value}
                    </div>
                  </div>
                  {statusBadge(alert.status)}
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
                    <Calendar size={12} />
                    {alert.daysUntil < 0 ? `${Math.abs(alert.daysUntil)}d ago` : `${alert.daysUntil}d left`}
                  </div>
                </div>
              ))}
              {dateAlerts.length > 10 && (
                <div className="text-center text-xs text-slate-400 py-2">
                  + {dateAlerts.length - 10} more items
                </div>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-4">Quick Actions</h2>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => navigate("/graph")}
                className="flex items-center gap-3 px-4 py-3 rounded-lg pm-accent-bg-light text-[var(--pm-accent)] dark:text-[var(--pm-accent)] hover:brightness-95 transition-colors text-sm font-medium"
              >
                <LayoutDashboard size={18} />
                Open Graph Editor
              </button>
              <button
                onClick={() => navigate("/cards")}
                className="flex items-center gap-3 px-4 py-3 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors text-sm font-medium"
              >
                <Box size={18} />
                View All Cards
              </button>
              <button
                onClick={() => navigate("/settings")}
                className="flex items-center gap-3 px-4 py-3 rounded-lg bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors text-sm font-medium"
              >
                <Settings size={18} />
                Open Settings
              </button>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-4">About</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              Project Manager (PMG) is a local-first desktop application for visually organizing projects,
              infrastructure, secrets, variables, and their relationships using an interactive graph.
            </p>
            <div className="mt-4 text-xs text-slate-400 dark:text-slate-600">
              Version 1.0.0 &bull; All data stored locally
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}