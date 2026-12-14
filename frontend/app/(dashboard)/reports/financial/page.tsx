'use client';

import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageHeader, Card, CardHeader, CardTitle, CardContent } from '@/lib/components/ui';
import { ReportExportActions } from '@/lib/components/reports/report-export-actions';
import { formatCurrency } from '@/lib/types/claim';
import { buildFinancialReport, loadFinancialReport } from './financial-report';

export default function FinancialSummaryReportPage() {
  const [report, setReport] = useState<ReturnType<typeof buildFinancialReport> | null>(null);
  const [error, setError] = useState('');
  const reportTitle = 'Financial Summary Report';

  useEffect(() => {
    let active = true;
    loadFinancialReport()
      .then(({ claims, jobs }) => { if (active) setReport(buildFinancialReport(claims, jobs)); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : 'Failed to load financial report'); });
    return () => { active = false; };
  }, []);

  return (
    <div className="p-6">
      <PageHeader
        title={reportTitle}
        actions={report && <ReportExportActions title={reportTitle} sections={[
          {
            title: 'Estimated Summary',
            rows: [
              { Metric: 'Agreed Repair Amount', Value: report.agreed, Notes: 'Approved amounts for non-cancelled jobs, all time; not confirmed payments' },
              { Metric: 'Expected Customer Excess', Value: report.excess, Notes: '10% of each agreed repair amount, rounded to the nearest tambala; not confirmed paid' },
              { Metric: 'Estimated Insurer Share', Value: report.insurer, Notes: 'Agreed repair amount less expected customer excess; not confirmed paid' },
              { Metric: 'Jobs Missing Approved Amount', Value: report.missingAmounts, Notes: 'Excluded from financial totals' },
            ],
          },
          { title: 'Estimated Amounts by Assignment Month', rows: report.monthly },
          { title: 'Estimated Amounts by Garage', rows: report.garages.map(({ name, jobs, agreed, excess, insurer }) => ({ name, jobs, agreed, excess, insurer })) },
        ]} />}
      />

      {error && <div role="alert">Unable to load the financial report: {error}</div>}
      {!error && !report && <div role="status">Loading financial report...</div>}
      {report && (
        <div className="space-y-6">
          <p className="text-sm text-gray-500">
            Estimates based on approved repair amounts for non-cancelled garage assignments.
            Expected excess is 10% of each agreed amount, rounded to the nearest tambala. These figures do not confirm payments by customers or the insurer.
          </p>
          {report.missingAmounts > 0 && (
            <p role="status" className="text-sm text-amber-700">
              {report.missingAmounts.toLocaleString()} {report.missingAmounts === 1 ? 'job has' : 'jobs have'} no approved amount and {report.missingAmounts === 1 ? 'is' : 'are'} excluded from the totals.
            </p>
          )}
          {report.garages.length === 0 && <p>No non-cancelled garage assignments with approved amounts are available.</p>}

          <Card>
            <CardHeader>
              <CardTitle>Estimated Repair Costs by Assignment Month</CardTitle>
              <p className="text-sm text-gray-500">Last six months, based on assignment date, not payment date</p>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={report.monthly}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip formatter={(value) => typeof value === 'number' ? formatCurrency(value) : value} />
                  <Legend />
                  <Bar dataKey="insurer" stackId="repair" fill="#3b82f6" name="Estimated insurer share" />
                  <Bar dataKey="excess" stackId="repair" fill="#f59e0b" name="Expected customer excess" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Estimated Repair Costs by Garage</CardTitle>
              <p className="text-sm text-gray-500">All-time non-cancelled assignments with approved amounts</p>
            </CardHeader>
            <CardContent>
              {report.garages.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead><tr className="border-b border-gray-200">
                      <th className="p-2">Garage</th><th className="p-2">Jobs</th><th className="p-2">Agreed</th><th className="p-2">Expected excess</th><th className="p-2">Insurer share</th>
                    </tr></thead>
                    <tbody>{report.garages.map((garage) => (
                      <tr key={garage.id} className="border-b border-gray-200">
                        <td className="p-2">{garage.name}</td><td className="p-2">{garage.jobs.toLocaleString()}</td>
                        <td className="p-2 whitespace-nowrap">{formatCurrency(garage.agreed)}</td>
                        <td className="p-2 whitespace-nowrap">{formatCurrency(garage.excess)}</td>
                        <td className="p-2 whitespace-nowrap">{formatCurrency(garage.insurer)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <p>No garage amounts to display.</p>}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
