'use client';

import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { ReportExportActions } from '@/lib/components/reports/report-export-actions';
import { buildGarageReport, loadGarageReportJobs } from './garage-report';
import styles from './page.module.css';

const garageColors = ['#1764a3', '#3c83ba', '#79afd2', '#24537a', '#a8cee4', '#508fa8', '#376b9c', '#87b9b9'];

export default function GaragePerformanceReportPage() {
  const [report, setReport] = useState<ReturnType<typeof buildGarageReport> | null>(null);
  const [error, setError] = useState('');
  const reportTitle = 'Garage Performance Report';

  useEffect(() => {
    let active = true;
    loadGarageReportJobs()
      .then((jobs) => { if (active) setReport(buildGarageReport(jobs)); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Failed to load garage report'); });
    return () => { active = false; };
  }, []);

  const avgRating = report?.avgRating == null ? 'Not available' : `${report.avgRating.toFixed(1)}/5`;
  const totalJobs = report?.regionData.reduce((sum, region) => sum + region.value, 0) ?? 0;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>Reports <span aria-hidden="true">/</span> Garage performance</p>
          <h1>{reportTitle}</h1>
          <p className={styles.intro}>Based on recorded repair jobs and customer feedback.</p>
        </div>
        {report && (
          <ReportExportActions
            title={reportTitle}
            sections={[
              {
                title: 'Summary',
                rows: [
                  { Metric: 'Jobs Assigned', Value: report.thisMonth, Notes: 'This month, including cancellations' },
                  { Metric: 'Average Rating', Value: avgRating, Notes: 'Customer feedback for garages with jobs' },
                ],
              },
              { title: 'Jobs by Garage', rows: report.garageData },
              { title: 'Monthly Repair Trends', rows: report.monthlyData },
              { title: 'Jobs by Region', rows: report.regionData.map(({ name, value }) => ({ name, value })) },
            ]}
          />
        )}
      </header>

      {error && <div role="alert" className={`${styles.state} ${styles.error}`}><strong>Unable to load the report</strong><span>Failed to load garage report: {error}</span></div>}
      {!error && !report && <div role="status" className={styles.state}><strong>Loading garage report</strong><span>Gathering repair jobs and customer feedback…</span></div>}
      {report && (
        <div className={styles.content}>
          {report.garageData.length === 0 && <div className={styles.emptyNotice}>No repair jobs have been recorded yet. The report will populate when jobs are assigned.</div>}

          <section aria-label="Report summary" className={styles.metrics}>
            <article className={`${styles.metric} ${styles.metricPrimary}`}>
              <div className={styles.metricTop}><h2>Jobs assigned</h2><span>This month</span></div>
              <p className={styles.metricValue}>{report.thisMonth.toLocaleString()}</p>
              <p className={styles.metricNote}>Including cancellations</p>
            </article>
            <article className={styles.metric}>
              <div className={styles.metricTop}><h2>Average rating</h2><span>Customer feedback</span></div>
              <p className={`${styles.metricValue} ${report.avgRating == null ? styles.unavailable : ''}`}>{avgRating}</p>
              <p className={styles.metricNote}>For garages with jobs</p>
            </article>
          </section>

          <div className={styles.panelGrid}>
            <section className={styles.panel} aria-labelledby="garage-heading">
              <div className={styles.panelHeader}>
                <div><p className={styles.sectionLabel}>Workload</p><h2 id="garage-heading">Jobs by garage</h2><p>All recorded assignments, all time.</p></div>
                <span className={styles.tag}>All time</span>
              </div>
              {report.garageData.length ? (
                <>
                  <div className={styles.legend}><span className={styles.blueDot} /> Jobs assigned</div>
                  <div className={styles.garageContent}>
                    <div className={styles.garageChart} aria-hidden="true">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={report.garageData} dataKey="repairs" nameKey="name" outerRadius="90%" startAngle={90} endAngle={-270} stroke="var(--theme-surface)" strokeWidth={2}>
                            {report.garageData.map((_, index) => <Cell key={index} fill={garageColors[index % garageColors.length]} />)}
                          </Pie>
                          <Tooltip
                            contentStyle={{ backgroundColor: 'var(--theme-surface)', borderColor: 'var(--theme-border)', color: 'var(--theme-text-primary)' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <ul className={styles.garageList} aria-label="Jobs by garage counts">
                      {report.garageData.map((garage, index) => (
                        <li key={index}>
                          <span className={styles.garageName}><span className={styles.statusDot} style={{ backgroundColor: garageColors[index % garageColors.length] }} aria-hidden="true" /><span>{garage.name}</span></span>
                          <strong>{garage.repairs.toLocaleString()}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              ) : <div className={styles.chartEmpty}>No garage assignments to display.</div>}
            </section>

            <section className={styles.panel} aria-labelledby="region-heading">
              <div className={styles.panelHeader}>
                <div><p className={styles.sectionLabel}>Regional overview</p><h2 id="region-heading">Jobs by region</h2><p>Assignments by garage region, including cancellations.</p></div>
                <span className={styles.tag}>All time</span>
              </div>
              {totalJobs > 0 ? (
                <div className={styles.statusContent}>
                  <div className={styles.donut} aria-hidden="true">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart><Pie data={report.regionData.filter((region) => region.value > 0)} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="90%" stroke="none" startAngle={90} endAngle={-270}>
                        {report.regionData.filter((region) => region.value > 0).map((region) => <Cell key={region.name} fill={region.color} />)}
                      </Pie><Tooltip /></PieChart>
                    </ResponsiveContainer>
                    <div className={styles.donutCenter}><strong>{totalJobs.toLocaleString()}</strong><span>total jobs</span></div>
                  </div>
                  <ul className={styles.statusList} aria-label="Jobs by region counts">
                    {report.regionData.map((region) => (
                      <li key={region.name}><span className={styles.statusName}><span className={styles.statusDot} style={{ backgroundColor: region.color }} />{region.name}</span><strong>{region.value.toLocaleString()}</strong></li>
                    ))}
                  </ul>
                </div>
              ) : <div className={styles.chartEmpty}>No regional assignments to display.</div>}
            </section>
          </div>

          <section className={styles.panel} aria-labelledby="trends-heading">
            <div className={styles.panelHeader}>
              <div><p className={styles.sectionLabel}>Activity over time</p><h2 id="trends-heading">Monthly repair trends</h2><p>Jobs assigned each month, including cancellations.</p></div>
              <span className={styles.tag}>Last 6 months</span>
            </div>
            <div className={styles.legend}><span className={styles.blueDot} /> Jobs assigned</div>
            <div className={styles.trendChart}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.monthlyData} margin={{ top: 10, right: 8, left: -20, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--theme-border)" strokeDasharray="3 3" />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: 'var(--theme-text-muted)', fontSize: 12 }} minTickGap={20} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--theme-text-muted)', fontSize: 12 }} />
                  <Tooltip cursor={{ fill: 'var(--theme-surface-hover)' }} contentStyle={{ backgroundColor: 'var(--theme-surface)', borderColor: 'var(--theme-border)', color: 'var(--theme-text-primary)' }} />
                  <Bar dataKey="repairs" name="Jobs assigned" fill="#1764a3" maxBarSize={48} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
