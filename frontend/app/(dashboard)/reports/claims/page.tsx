'use client';

import { useEffect, useState } from 'react';
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
} from '@/lib/components/ui';
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { ReportExportActions } from '@/lib/components/reports/report-export-actions';
import { buildClaimsReport, loadClaimsReport } from './claims-report';

export default function ClaimsReportPage() {
  const [report, setReport] = useState<ReturnType<typeof buildClaimsReport> | null>(null);
  const [error, setError] = useState('');
  const reportTitle = 'Claims Report';

  useEffect(() => {
    let active = true;
    loadClaimsReport()
      .then(({ claims, jobs }) => { if (active) setReport(buildClaimsReport(claims, jobs)); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Failed to load claims report'); });
    return () => { active = false; };
  }, []);

  const avgProcessing = report?.avgProcessing == null ? 'Not available' : `${report.avgProcessing.toFixed(1)} days`;
  const statusTotal = report?.claimsByStatus.reduce((total, status) => total + status.value, 0) ?? 0;

  return (
    <div className="p-6">
      <PageHeader
        title={reportTitle}
        actions={
          report && <ReportExportActions
            title={reportTitle}
            sections={[
              {
                title: 'Summary',
                rows: [
                  { Metric: 'Total Claims', Value: report.totalThisMonth, Notes: 'Submitted this month' },
                  { Metric: 'Pending', Value: report.pending, Notes: 'Currently open, all time' },
                  { Metric: 'Garage Assigned', Value: report.assignedThisMonth, Notes: 'First assigned this month' },
                  { Metric: 'Average Processing', Value: avgProcessing, Notes: 'Submission to first garage assignment, all recorded assignments' },
                ],
              },
              { title: 'Claims by Status', rows: report.claimsByStatus.map(({ name, value }) => ({ name, value })) },
              { title: 'Claims by Type', rows: report.claimsByType },
              { title: 'Monthly Claims Trend', rows: report.monthlyClaims },
              { title: 'Average Time to Garage Assignment by Month', rows: report.processingTime.map(({ month, avgDays }) => ({ month, avgDays: avgDays ?? 'Not available' })) },
            ]}
          />
        }
      />

      {error && <div role="alert">Unable to load the claims report: {error}</div>}
      {!error && !report && <div role="status">Loading claims report...</div>}
      {report && (
      <div className="space-y-6">
        <p className="text-sm text-gray-500">Based on claims accessible to your account when this report was opened. Status and type counts are all-time totals. Assignment figures use the first recorded garage job for each claim, including cancelled jobs.</p>
        {report.claimsByStatus.length === 0 && <p>No claims have been recorded yet.</p>}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Total Claims</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{report.totalThisMonth.toLocaleString()}</div>
              <div className="text-sm text-gray-500">Submitted this month</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Pending</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{report.pending.toLocaleString()}</div>
              <div className="text-sm text-gray-500">Currently open, all time</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Garage Assigned</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{report.assignedThisMonth.toLocaleString()}</div>
              <div className="text-sm text-gray-500">First assigned this month</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Avg. Processing</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{avgProcessing}</div>
              <div className="text-sm text-gray-500">Submission to first garage assignment, all recorded assignments</div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Claims by Status</CardTitle>
            </CardHeader>
            <CardContent>
              {statusTotal > 0 ? <>
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={report.claimsByStatus}
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    fill="#8884d8"
                    dataKey="value"
                  >
                    {report.claimsByStatus.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <ul aria-label="Claims by status" className="space-y-2">
                {report.claimsByStatus.map(({ name, value, color }) => (
                  <li key={name} className="flex items-start justify-between gap-4 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                      <span className="break-words">{name}</span>
                    </span>
                    <span className="shrink-0">{value.toLocaleString()} ({(value / statusTotal * 100).toFixed(0)}%)</span>
                  </li>
                ))}
              </ul>
              </> : <p>No claim statuses to display.</p>}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Claims by Type</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={report.claimsByType} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" />
                  <YAxis dataKey="name" type="category" width={100} />
                  <Tooltip />
                  <Bar dataKey="value" fill="#3b82f6" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Monthly Claims Trend</CardTitle>
              <p className="text-sm text-gray-500">Submissions and first garage assignments in the last six months</p>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={report.monthlyClaims}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="submitted" fill="#6366f1" name="Submitted" />
                  <Bar dataKey="assigned" fill="#10b981" name="Garage assigned" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Average Time to Garage Assignment by Month</CardTitle>
              <p className="text-sm text-gray-500">Submission to first garage assignment; six months ending with the latest assignment</p>
            </CardHeader>
            <CardContent>
              {report.processingTime.length > 0 ? <>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={report.processingTime}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis label={{ value: 'Days', angle: -90, position: 'insideLeft' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="avgDays" name="Average days" stroke="#3b82f6" strokeWidth={2} dot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
              <ul aria-label="Average processing time by assignment month" className="mt-4 space-y-1 text-sm">
                {report.processingTime.filter(({ avgDays }) => avgDays !== null).map(({ month, avgDays }) => (
                  <li key={month}>{month}: {avgDays?.toFixed(1)} days</li>
                ))}
              </ul>
              </> : <p>No garage assignments recorded.</p>}
            </CardContent>
          </Card>
        </div>
      </div>
      )}
    </div>
  );
}
