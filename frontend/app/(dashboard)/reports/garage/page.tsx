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
  ComposedChart,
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
import { buildGarageReport, loadGarageReportJobs } from './garage-report';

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

  const avgTime = report?.avgTime == null ? 'Not available' : `${report.avgTime.toFixed(1)} days`;
  const avgRating = report?.avgRating == null ? 'Not available' : `${report.avgRating.toFixed(1)}/5`;

  return (
    <div className="p-6">
      <PageHeader
        title={reportTitle}
        description="Based on recorded repair jobs and customer feedback."
        actions={report ? (
          <ReportExportActions
            title={reportTitle}
            sections={[
              {
                title: 'Summary',
                rows: [
                  { Metric: 'Jobs Assigned', Value: report.thisMonth, Notes: 'This month, including cancellations' },
                  { Metric: 'Average Repair Time', Value: avgTime, Notes: 'Completed jobs, all time' },
                  { Metric: 'Average Rating', Value: avgRating, Notes: 'Customer feedback for garages with jobs' },
                ],
              },
              { title: 'Jobs by Garage', rows: report.garageData },
              { title: 'Monthly Repair Trends', rows: report.monthlyData.map(({ month, repairs, avgTime: time }) => ({ month, repairs, avgTime: time == null ? 'Not available' : Number(time.toFixed(1)) })) },
              { title: 'Repair Status Distribution', rows: report.statusData.map(({ name, value }) => ({ name, value })) },
            ]}
          />
        ) : undefined}
      />

      {error && <div role="alert" className="text-red-600">Failed to load garage report: {error}</div>}
      {!error && !report && <div role="status">Loading garage report...</div>}
      {report && (
      <div className="space-y-6">
        {report.garageData.length === 0 && <p>No repair jobs have been recorded yet.</p>}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Jobs Assigned</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{report.thisMonth}</div>
              <div className="text-sm text-gray-500">This month, including cancellations</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Average Repair Time</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{avgTime}</div>
              <div className="text-sm text-gray-500">Completed jobs, all time</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Average Rating</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{avgRating}</div>
              <div className="text-sm text-gray-500">Customer feedback for garages with jobs</div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Jobs by Garage (All Time)</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={report.garageData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="name" angle={-45} textAnchor="end" height={100} />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="repairs" fill="#3b82f6" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Repair Status Distribution</CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <PieChart>
                  <Pie
                    data={report.statusData}
                    cx="50%"
                    cy="50%"
                    labelLine={false}
                    label={({ name, percent }) => `${name}: ${((percent ?? 0) * 100).toFixed(0)}%`}
                    outerRadius={80}
                    fill="#8884d8"
                    dataKey="value"
                  >
                    {report.statusData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Monthly Repair Trends</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-gray-500">Jobs assigned and average repair time for jobs completed each month.</p>
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={report.monthlyData}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="month" />
                <YAxis yAxisId="left" />
                <YAxis yAxisId="right" orientation="right" />
                <Tooltip />
                <Legend />
                <Bar yAxisId="left" dataKey="repairs" name="Jobs assigned" fill="#3b82f6" />
                <Line yAxisId="right" type="monotone" dataKey="avgTime" name="Average days" stroke="#f59e0b" strokeWidth={2} />
              </ComposedChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
      )}
    </div>
  );
}
