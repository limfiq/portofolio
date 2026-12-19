"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/config/supabaseClient";

const stripHtml = (value) => {
    if (!value) return "";
    return String(value).replace(/<[^>]*>?/gm, "").replace(/&nbsp;/g, " ").trim();
};

const icons = {
    publication: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
    ),
    research: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
        </svg>
    ),
    community: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
        </svg>
    ),
    location: (
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
    ),
};

function TrendChart({ years, publicationValues, researchValues, communityValues }) {
    const width = 720;
    const height = 220;
    const left = 42;
    const right = 18;
    const top = 18;
    const bottom = 34;
    const chartWidth = width - left - right;
    const chartHeight = height - top - bottom;
    const maxValue = Math.max(...publicationValues, ...researchValues, ...communityValues, 2);

    const point = (values, index) => ({
        x: left + (values.length === 1 ? chartWidth / 2 : index * chartWidth / (values.length - 1)),
        y: top + chartHeight - (values[index] / maxValue) * chartHeight,
    });

    const path = (values) => values.map((_, index) => {
        const p = point(values, index);
        return `${index === 0 ? "M" : "L"} ${p.x} ${p.y}`;
    }).join(" ");

    const series = [
        { values: publicationValues, color: "#2563eb", label: "Publikasi" },
        { values: researchValues, color: "#10b981", label: "Penelitian" },
        { values: communityValues, color: "#f59e0b", label: "Pengabdian" },
    ];

    return (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[220px]" role="img" aria-label="Grafik tren lima tahun">
            {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = top + chartHeight - ratio * chartHeight;
                return (
                    <g key={ratio}>
                        <line x1={left} y1={y} x2={width - right} y2={y} stroke="currentColor" className="text-slate-200 dark:text-slate-800" strokeDasharray="4 4" />
                        <text x={left - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[10px]">{Math.round(ratio * maxValue)}</text>
                    </g>
                );
            })}
            {series.map((item) => (
                <g key={item.label}>
                    <path d={path(item.values)} fill="none" stroke={item.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                    {item.values.map((value, index) => {
                        const p = point(item.values, index);
                        return <circle key={index} cx={p.x} cy={p.y} r="4" fill="white" stroke={item.color} strokeWidth="2" />;
                    })}
                </g>
            ))}
            {years.map((year, index) => {
                const x = left + (years.length === 1 ? chartWidth / 2 : index * chartWidth / (years.length - 1));
                return <text key={year} x={x} y={height - 8} textAnchor="middle" className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold">{year}</text>;
            })}
        </svg>
    );
}

export default function HomepageAcademicDashboard() {
    const [publications, setPublications] = useState([]);
    const [research, setResearch] = useState([]);
    const [community, setCommunity] = useState([]);
    const [totals, setTotals] = useState({ publications: 0, research: 0, community: 0 });
    const [loading, setLoading] = useState(true);
    const [activeType, setActiveType] = useState("Semua");

    useEffect(() => {
        const fetchDashboard = async () => {
            const [pubResult, researchResult, communityResult] = await Promise.all([
                supabase.from("publications").select("id, title, year, type, publisher, status, status_changed, created_at, slug", { count: "exact" }).order("year", { ascending: false }).limit(30),
                supabase.from("research_projects").select("id, title, abstract, year_start, year_end, role, funding_source, slug", { count: "exact" }).order("year_start", { ascending: false }).limit(30),
                supabase.from("community_services").select("id, title, description, year, location, slug", { count: "exact" }).order("year", { ascending: false }).limit(30),
            ]);
            setPublications(pubResult.data || []);
            setResearch(researchResult.data || []);
            setCommunity(communityResult.data || []);
            setTotals({
                publications: pubResult.count || pubResult.data?.length || 0,
                research: researchResult.count || researchResult.data?.length || 0,
                community: communityResult.count || communityResult.data?.length || 0,
            });
            setLoading(false);
        };
        fetchDashboard();
    }, []);

    const currentYear = new Date().getFullYear();
    const years = useMemo(() => Array.from({ length: 5 }, (_, i) => currentYear - 4 + i), [currentYear]);
    const publicationValues = years.map((year) => publications.filter((item) => Number(item.year) === year).length);
    const researchValues = years.map((year) => research.filter((item) => Number(item.year_start) === year).length);
    const communityByYear = years.map((year) => community.filter((item) => Number(item.year) === year).length);

    const latestItems = useMemo(() => {
        const pubs = publications.map((item) => ({
            id: `pub-${item.id}`,
            title: item.title,
            category: "Publikasi",
            detail: item.publisher || item.type || "Publikasi ilmiah",
            year: item.year,
            status: item.status || "Published",
            href: item.slug ? `/publications/${item.slug}` : "/publications",
        }));
        const researchItems = research.map((item) => ({
            id: `research-${item.id}`,
            title: item.title,
            category: "Penelitian",
            detail: item.funding_source || item.role || "Proyek riset",
            year: item.year_start,
            status: "Aktif",
            href: item.slug ? `/project/${item.slug}` : "/penelitian",
        }));
        const communityItems = community.map((item) => ({
            id: `community-${item.id}`,
            title: item.title,
            category: "Pengabdian",
            detail: item.location || "Pengabdian masyarakat",
            year: item.year,
            status: "Selesai",
            href: item.slug ? `/activity/${item.slug}` : "/pengabdian",
        }));
        const combined = [...pubs, ...researchItems, ...communityItems].sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
        return combined.filter((item) => activeType === "Semua" || item.category === activeType).slice(0, 6);
    }, [publications, research, community, activeType]);

    const locationCount = new Set(community.map((item) => item.location).filter(Boolean)).size;
    const distribution = [
        { label: "Publikasi", value: totals.publications, color: "#2563eb" },
        { label: "Penelitian", value: totals.research, color: "#10b981" },
        { label: "Pengabdian", value: totals.community, color: "#f59e0b" },
    ];
    const totalDistribution = distribution.reduce((sum, item) => sum + item.value, 0);
    let cursor = 0;
    const donut = distribution.map((item) => {
        const start = totalDistribution ? cursor : 0;
        cursor += totalDistribution ? (item.value / totalDistribution) * 100 : 0;
        return `${item.color} ${start}% ${cursor}%`;
    }).join(", ");

    const kpis = [
        { label: "Total Publikasi", value: totals.publications, note: "Jurnal, prosiding & buku", icon: icons.publication, tone: "text-blue-600 bg-blue-50 dark:bg-blue-950/40", href: "/publications" },
        { label: "Total Penelitian", value: totals.research, note: "Proyek riset aktif & selesai", icon: icons.research, tone: "text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40", href: "/penelitian" },
        { label: "Pengabdian", value: totals.community, note: "Aktivitas masyarakat", icon: icons.community, tone: "text-amber-600 bg-amber-50 dark:bg-amber-950/40", href: "/pengabdian" },
        { label: "Lokasi Binaan", value: locationCount, note: "Wilayah pengabdian", icon: icons.location, tone: "text-indigo-600 bg-indigo-50 dark:bg-indigo-950/40", href: "/pengabdian" },
    ];

    return (
        <section className="py-16 md:py-20 bg-slate-50/70 dark:bg-slate-950/30">
            <div className="max-w-7xl mx-auto px-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                    <div>
                        <span className="text-blue-600 dark:text-blue-400 font-bold tracking-[0.18em] text-xs uppercase">Ruang Akademik</span>
                        <h2 className="mt-2 text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white">Publikasi, Penelitian & Pengabdian</h2>
                    </div>
                    <Link href="/penelitian-pengabdian" className="text-sm font-bold text-blue-600 dark:text-blue-400 hover:underline">
                        Lihat ringkasan lengkap <span aria-hidden="true">&rarr;</span>
                    </Link>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5 mb-6">
                    {kpis.map((kpi) => (
                        <Link key={kpi.label} href={kpi.href} className="clay-card bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 md:p-6 flex items-center justify-between hover:-translate-y-1 transition-all">
                            <div>
                                <p className="text-[11px] md:text-xs font-bold text-slate-400 uppercase tracking-wider">{kpi.label}</p>
                                <p className="mt-1 text-3xl font-black text-slate-900 dark:text-white">{loading ? "—" : kpi.value}</p>
                                <p className="mt-1 text-[10px] md:text-xs text-slate-500">{kpi.note}</p>
                            </div>
                            <div className={`w-11 h-11 shrink-0 rounded-xl flex items-center justify-center ${kpi.tone}`}>
                                {kpi.icon}
                            </div>
                        </Link>
                    ))}
                </div>

                <div className="grid lg:grid-cols-[1.55fr_0.85fr] gap-6 mb-6">
                    <div className="clay-card bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 md:p-6">
                        <div className="flex flex-wrap justify-between gap-3 mb-2">
                            <div>
                                <h3 className="font-bold text-slate-900 dark:text-white">Tren akademik</h3>
                                <p className="text-xs text-slate-500 mt-1">Aktivitas lima tahun terakhir</p>
                            </div>
                            <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-500">
                                <span><i className="inline-block w-2.5 h-2.5 rounded-full bg-blue-600 mr-1.5" />Publikasi</span>
                                <span><i className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 mr-1.5" />Penelitian</span>
                                <span><i className="inline-block w-2.5 h-2.5 rounded-full bg-amber-500 mr-1.5" />Pengabdian</span>
                            </div>
                        </div>
                        {loading ? <div className="h-[220px] animate-shimmer rounded-xl" /> : (
                            <TrendChart years={years} publicationValues={publicationValues} researchValues={researchValues} communityValues={communityByYear} />
                        )}
                    </div>

                    <div className="clay-card bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 md:p-6">
                        <h3 className="font-bold text-slate-900 dark:text-white">Distribusi aktivitas</h3>
                        <p className="text-xs text-slate-500 mt-1">Proporsi berdasarkan kategori</p>
                        <div className="flex items-center gap-7 mt-6">
                            <div
                                className="w-36 h-36 md:w-40 md:h-40 rounded-full shrink-0 grid place-items-center"
                                style={{ background: totalDistribution ? `conic-gradient(${donut})` : "#e2e8f0" }}
                            >
                                <div className="w-20 h-20 md:w-24 md:h-24 rounded-full bg-white dark:bg-slate-900 grid place-items-center text-center">
                                    <div>
                                        <strong className="block text-2xl text-slate-900 dark:text-white">{loading ? "—" : totalDistribution}</strong>
                                        <span className="text-[10px] text-slate-400">Total</span>
                                    </div>
                                </div>
                            </div>
                            <div className="space-y-3 flex-1">
                                {distribution.map((item) => (
                                    <div key={item.label} className="flex items-center justify-between gap-3 text-xs">
                                        <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                                            <i className="w-2.5 h-2.5 rounded-sm" style={{ background: item.color }} />
                                            {item.label}
                                        </span>
                                        <strong className="text-slate-900 dark:text-white">{loading ? "—" : item.value}</strong>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>

                <div className="clay-card bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl overflow-hidden">
                    <div className="px-5 md:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
                        <div>
                            <h3 className="font-bold text-slate-900 dark:text-white">Aktivitas akademik terbaru</h3>
                            <p className="text-xs text-slate-500 mt-1">Publikasi, proyek riset, dan pengabdian masyarakat</p>
                        </div>
                        <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                            {["Semua", "Publikasi", "Penelitian", "Pengabdian"].map((type) => (
                                <button
                                    key={type}
                                    type="button"
                                    onClick={() => setActiveType(type)}
                                    className={`px-3 py-2 text-[11px] font-bold rounded-lg transition-colors ${activeType === type ? "bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm" : "text-slate-500"}`}
                                >
                                    {type}
                                </button>
                            ))}
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead>
                                <tr className="text-[11px] text-slate-400 uppercase tracking-wider border-b border-slate-100 dark:border-slate-800">
                                    <th className="px-5 md:px-6 py-3 font-bold">Judul</th>
                                    <th className="px-4 py-3 font-bold">Kategori</th>
                                    <th className="px-4 py-3 font-bold">Rincian</th>
                                    <th className="px-4 py-3 font-bold">Tahun</th>
                                    <th className="px-5 py-3 font-bold text-right">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                                {loading ? (
                                    <tr><td colSpan="5" className="px-6 py-10 text-center text-sm text-slate-400">Memuat data akademik...</td></tr>
                                ) : latestItems.length === 0 ? (
                                    <tr><td colSpan="5" className="px-6 py-10 text-center text-sm text-slate-400">Belum ada data pada kategori ini.</td></tr>
                                ) : latestItems.map((item) => (
                                    <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                                        <td className="px-5 md:px-6 py-4">
                                            <p className="max-w-md text-sm font-semibold text-slate-800 dark:text-slate-100 line-clamp-2">{stripHtml(item.title)}</p>
                                        </td>
                                        <td className="px-4 py-4">
                                            <span className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold ${item.category === "Publikasi" ? "bg-blue-50 text-blue-700" : item.category === "Penelitian" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                                                {item.category}
                                            </span>
                                        </td>
                                        <td className="px-4 py-4 text-xs text-slate-500 max-w-[220px] truncate">{stripHtml(item.detail)}</td>
                                        <td className="px-4 py-4 text-xs font-semibold text-slate-600 dark:text-slate-300">{item.year || "-"}</td>
                                        <td className="px-5 py-4 text-right">
                                            <Link href={item.href} className="inline-flex px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400">
                                                Detail
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </section>
    );
}
