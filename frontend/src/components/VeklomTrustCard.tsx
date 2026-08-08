import React, { useState, useEffect } from "react";
import {
  ShieldCheck, Activity, Zap, Eye, GitBranch,
  CheckCircle2, Clock, Database, Cpu, ArrowRight, Star,
  RefreshCw, BarChart3, TrendingUp, AlertTriangle
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface TrustAxis { label: string; value: number; color: string; }
interface AgentCard {
  name: string; maker: string; icon: string;
  tags: string[]; features: string[];
  model: string; context: string; openSource?: boolean;
}

const HexRadar: React.FC<{ axes: TrustAxis[]; size?: number; animated?: boolean }> = ({ axes, size = 200, animated = true }) => {
  const cx = size / 2, cy = size / 2, r = size * 0.38, n = axes.length;
  const angleOf = (i: number) => (Math.PI * 2 * i) / n - Math.PI / 2;
  const pointAt = (frac: number, i: number) => ({
    x: cx + r * frac * Math.cos(angleOf(i)), y: cy + r * frac * Math.sin(angleOf(i)),
  });
  const [progress, setProgress] = useState(animated ? 0 : 1);
  useEffect(() => {
    if (!animated) return;
    const timeout = setTimeout(() => setProgress(1), 100);
    return () => clearTimeout(timeout);
  }, [animated]);

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {[0.25, 0.5, 0.75, 1.0].map((frac, li) => (
        <polygon key={li} fill="none" stroke={frac === 1 ? "#1a3a2a" : "#0f2a1a"} strokeWidth={frac === 1 ? 1.5 : 0.8}
          points={axes.map((_, i) => `${pointAt(frac, i).x},${pointAt(frac, i).y}`).join(" ")} />
      ))}
      <polygon
        fill="rgba(0,255,160,0.08)" stroke="#00ffa0" strokeWidth={1.5}
        points={axes.map((a, i) => `${pointAt((a.value / 100) * progress, i).x},${pointAt((a.value / 100) * progress, i).y}`).join(" ")}
        style={{ transition: "all 0.8s ease" }} />
      {axes.map((a, i) => {
        const pt = pointAt(1.2, i);
        return <text key={i} x={pt.x} y={pt.y} textAnchor="middle" dominantBaseline="middle" fill="#8aaa95" fontSize={9} fontFamily="monospace">{a.label}</text>;
      })}
    </svg>
  );
};

export const VeklomTrustCard: React.FC = () => {
  const [activeView, setActiveView] = useState("primary");
  const axes = [
    { label: "Security", value: 95, color: "#00ffa0" },
    { label: "Reliability", value: 94, color: "#00ffa0" },
    { label: "Performance", value: 93, color: "#00ffa0" },
    { label: "Interop", value: 92, color: "#00ffa0" },
    { label: "Observability", value: 91, color: "#00ffa0" },
    { label: "Governance", value: 93, color: "#00ffa0" },
  ];

  const agents = [
    { name: "Claude Code", maker: "Anthropic", icon: "⬡", tags: ["Terminal", "Cloud"], features: ["Full codebase understanding", "Terminal execution", "Git operations"], model: "Locked", context: "Project memory" },
    { name: "Windsurf", maker: "Cognition", icon: "◈", tags: ["IDE", "Standalone"], features: ["Cascade context engine", "Flows automation", "Deep codebase search"], model: "Multi-provider", context: "Indexed codebase" },
    { name: "Cursor", maker: "Cursor", icon: "◇", tags: ["Terminal", "IDE"], features: ["Multi-file Composer", "Background agents", "Codebase indexing"], model: "Multi-provider", context: "Indexed codebase" },
    { name: "Codex", maker: "OpenAI", icon: "○", tags: ["Terminal", "Standalone", "Cloud"], features: ["File read/write", "Command execution", "Web browsing"], model: "Locked", context: "Project memory", openSource: true },
  ];

  return (
    <div className="font-mono text-white p-4 space-y-4" style={{ background: "#040d04", border: "1px solid #0f2a0f" }}>
      <div className="flex gap-2 border-b border-[#0f2a0f] pb-4">
        <button onClick={() => setActiveView("primary")} className="text-[10px] px-2 py-1 uppercase font-bold" style={{ background: activeView === "primary" ? "#00ffa022" : "", color: activeView === "primary" ? "#00ffa0" : "#2a5a2a" }}>Trust Card</button>
        <button onClick={() => setActiveView("agents")} className="text-[10px] px-2 py-1 uppercase font-bold" style={{ background: activeView === "agents" ? "#00ffa022" : "", color: activeView === "agents" ? "#00ffa0" : "#2a5a2a" }}>Agents (VNP Setup)</button>
      </div>
      {activeView === "primary" && (
        <div className="flex flex-col md:flex-row gap-8 items-center p-6 border border-[#1a3a1a] bg-[#050f05]">
           <div>
             <div className="text-[10px] text-[#2a5a2a] uppercase tracking-widest mb-2">Overall Trust Score</div>
             <div className="text-6xl font-black text-[#00ffa0] tracking-tighter">93.5<span className="text-xl text-[#1a3a1a]">/100</span></div>
             <div className="mt-4 space-y-1">
               {axes.map(a => (
                 <div key={a.label} className="flex gap-3 text-[10px]">
                   <span className="text-[#3a6a3a] w-24 text-right uppercase">{a.label}</span>
                   <span className="text-[#00ffa0] font-bold">{a.value}</span>
                 </div>
               ))}
             </div>
           </div>
           <div className="flex-1 flex justify-center">
             <HexRadar axes={axes} size={280} />
           </div>
        </div>
      )}
      {activeView === "agents" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {agents.map(a => (
            <div key={a.name} className="p-4 border border-[#1a3a1a] bg-[#050f05] hover:border-[#00ffa044] hover:bg-[#00ffa00a] transition-all">
              <div className="flex justify-between items-start mb-2">
                <div className="flex gap-2 items-center">
                  <div className="w-8 h-8 flex items-center justify-center border border-[#1a3a1a] text-[#3a6a3a] text-lg font-black">{a.icon}</div>
                  <div>
                    <div className="text-[#fff] font-bold text-sm uppercase tracking-wider">{a.name}</div>
                    <div className="text-[9px] text-[#3a6a3a] uppercase">{a.maker}</div>
                  </div>
                </div>
                {a.openSource && <span className="text-[7px] text-[#00ffa0] border border-[#00ffa044] px-1 bg-[#00ffa011] uppercase font-bold">Open Source</span>}
              </div>
              <div className="flex flex-wrap gap-1 mb-3">
                {a.tags.map(t => <span key={t} className="text-[9px] border px-1 border-[#00ffa022] text-[#00ffa0] bg-[#00ffa005] uppercase tracking-widest">{t}</span>)}
              </div>
              <div className="space-y-1 mt-2 border-t border-[#0f2a0f] pt-2">
                {a.features.map(f => (
                  <div key={f} className="text-[9px] text-[#4a6a4a] flex items-center gap-2">
                    <div className="w-1 h-1 bg-[#2a5a2a]" /> {f}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
export default VeklomTrustCard;
