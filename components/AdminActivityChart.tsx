import React from 'react';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

type ChartPoint = { date: string; count: number; revenue: number; commission: number };

export const AdminActivityChart: React.FC<{ data: ChartPoint[] }> = ({ data }) => (
  <ResponsiveContainer width="100%" height="100%">
    <AreaChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
      <defs>
        <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#d8f044" stopOpacity={0.24} /><stop offset="95%" stopColor="#d8f044" stopOpacity={0} /></linearGradient>
        <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#47d9d0" stopOpacity={0.2} /><stop offset="95%" stopColor="#47d9d0" stopOpacity={0} /></linearGradient>
      </defs>
      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.05)" />
      <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#b7bbc6', fontSize: 9, fontWeight: 800 }} dy={12} />
      <YAxis yAxisId="left" axisLine={false} tickLine={false} tick={{ fill: '#b7bbc6', fontSize: 11, fontWeight: 800 }} />
      <YAxis yAxisId="right" orientation="right" axisLine={false} tickLine={false} tick={{ fill: '#47d9d0', fontSize: 11, fontWeight: 800 }} />
      <Tooltip contentStyle={{ borderRadius: '12px', border: '1px solid rgba(255,255,255,0.14)', backgroundColor: '#3b3d4b', color: '#f4f4f6', padding: '12px' }} itemStyle={{ fontWeight: 700, fontSize: 12 }} />
      <Area yAxisId="left" type="monotone" dataKey="count" name="הזמנות" stroke="#d8f044" strokeWidth={3} fillOpacity={1} fill="url(#colorCount)" />
      <Area yAxisId="right" type="monotone" dataKey="revenue" name="הכנסה" stroke="#47d9d0" strokeWidth={3} fillOpacity={1} fill="url(#colorRev)" />
      <Area yAxisId="right" type="monotone" dataKey="commission" name="עמלה" stroke="#f6bd60" strokeWidth={2} strokeDasharray="6 6" fill="transparent" />
    </AreaChart>
  </ResponsiveContainer>
);
