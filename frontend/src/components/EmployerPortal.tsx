import { useCallback, useEffect, useState } from 'react';
import {
  Briefcase, CheckCircle2, CalendarCheck, RefreshCw, ShieldCheck, Users
} from 'lucide-react';
import { apiClient } from '../services/apiClient';
import type { CandidateApplication, SupportedLang } from '../types/profile';

interface EmployerPortalProps {
  lang: SupportedLang;
}

export default function EmployerPortal({ lang }: EmployerPortalProps) {
  const [applications, setApplications] = useState<CandidateApplication[]>([]);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [toastMsg, setToastMsg] = useState('');

  const isHindi = lang === 'hi-IN';

  const triggerToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(''), 3200);
  };

  const fetchApplicants = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const list = await apiClient.getEmployerApplications(verifiedOnly);
      setApplications(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not reach backend API. Make sure backend server is running on port 5000.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [verifiedOnly]);

  useEffect(() => {
    let active = true;
    apiClient
      .getEmployerApplications(verifiedOnly)
      .then((list) => {
        if (!active) return;
        setApplications(list);
        setErrorMsg('');
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Could not reach backend API. Make sure backend server is running on port 5000.'
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [verifiedOnly]);

  const handleStatusUpdate = async (
    app: CandidateApplication,
    nextStatus: CandidateApplication['status']
  ) => {
    try {
      const updated = await apiClient.updateApplicationStatus(app.id, nextStatus);
      setApplications((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      triggerToast(`✅ ${app.candidateName} marked as "${nextStatus}"`);
    } catch (err) {
      triggerToast(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const verifiedCount = applications.filter((a) => a.verified).length;
  const shortlistedCount = applications.filter(
    (a) => a.status === 'Shortlisted' || a.status === 'Interview Scheduled'
  ).length;

  return (
    <section className="employer-hub">
      {toastMsg && <div className="toast-banner" role="status">{toastMsg}</div>}

      <div className="hub-header">
        <div>
          <span className="scgj-pill">LIVE EMPLOYER HIRING PORTAL • BACKEND PERSISTENT</span>
          <h1>
            {isHindi
              ? 'ग्रीन-कॉलर आवेदक और शॉर्टलिस्ट पोर्टल'
              : 'Green-Collar Applicant Pipeline'}
          </h1>
          <p>
            {isHindi
              ? 'वर्कर स्क्रीन से आए वास्तविक आवेदक यहाँ लाइव दिखते हैं—शॉर्टलिस्ट करने पर वर्कर का स्टेटस तुरंत बदलता है।'
              : 'Real candidates who applied from the Worker screen appear here live. Shortlist actions persist across refreshes.'}
          </p>
        </div>

        <button type="button" className="btn-ghost" onClick={fetchApplicants}>
          <RefreshCw size={15} />
          <span>Refresh Live</span>
        </button>
      </div>

      <div className="kpi-grid">
        <div className="card kpi-card">
          <div className="kpi-icon-box"><Users size={22} /></div>
          <div>
            <span>Total Live Applicants</span>
            <h3>{applications.length}</h3>
          </div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-icon-box"><ShieldCheck size={22} /></div>
          <div>
            <span>Level 1 Skill Verified</span>
            <h3>{verifiedCount}</h3>
          </div>
        </div>
        <div className="card kpi-card">
          <div className="kpi-icon-box"><Briefcase size={22} /></div>
          <div>
            <span>Shortlisted / Interview</span>
            <h3>{shortlistedCount}</h3>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="table-toolbar">
          <div>
            <h3>Candidates Ready for Review</h3>
            <p className="summary-text">Filter by oral trade verification status or shortlist directly.</p>
          </div>

          <div className="filter-pills" role="group" aria-label="Filter Applicants">
            <button
              type="button"
              className={!verifiedOnly ? 'active' : ''}
              onClick={() => setVerifiedOnly(false)}
            >
              All Applicants
            </button>
            <button
              type="button"
              className={verifiedOnly ? 'active' : ''}
              onClick={() => setVerifiedOnly(true)}
            >
              Verified Only
            </button>
          </div>
        </div>

        {errorMsg && <p className="error-text" style={{ marginBottom: '12px' }}>{errorMsg}</p>}

        <div className="table-wrap">
          <table className="candidate-table">
            <thead>
              <tr>
                <th>Candidate & Phone</th>
                <th>Passport ID</th>
                <th>Trade & Applied Role</th>
                <th>Readiness</th>
                <th>Verification</th>
                <th>Status & Action</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '24px', color: 'var(--muted)' }}>
                    Loading live applications from backend store...
                  </td>
                </tr>
              ) : applications.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '28px', color: 'var(--muted)' }}>
                    No applications yet. Go to Worker Voice Workspace, analyze any trade, and click 1-Tap Apply to see candidates appear here live!
                  </td>
                </tr>
              ) : (
                applications.map((app) => (
                  <tr key={app.id}>
                    <td>
                      <strong>{app.candidateName}</strong>
                      <div className="sub-td">{app.phone} • {app.district}</div>
                    </td>
                    <td>
                      <span className="scgj-pill">{app.passportId}</span>
                    </td>
                    <td>
                      <strong>{app.role}</strong>
                      <div className="sub-td">{app.tradeLabel} • {app.company}</div>
                    </td>
                    <td><strong>{app.readiness}%</strong></td>
                    <td>
                      {app.verified ? (
                        <span className="verified-stamp">
                          <ShieldCheck size={12} /> Level 1 Verified
                        </span>
                      ) : (
                        <span className="unverified-stamp">Self-Reported</span>
                      )}
                    </td>
                    <td>
                      <div className="job-btns">
                        {app.status === 'Applied' && (
                          <button
                            type="button"
                            className="btn-apply"
                            onClick={() => handleStatusUpdate(app, 'Shortlisted')}
                          >
                            <CheckCircle2 size={14} /> Shortlist
                          </button>
                        )}
                        {app.status === 'Shortlisted' && (
                          <>
                            <span className="verified-stamp">Shortlisted</span>
                            <button
                              type="button"
                              className="btn-small"
                              onClick={() => handleStatusUpdate(app, 'Interview Scheduled')}
                            >
                              <CalendarCheck size={14} /> Schedule
                            </button>
                          </>
                        )}
                        {app.status === 'Interview Scheduled' && (
                          <span className="verified-stamp">
                            <CalendarCheck size={12} /> Interview Scheduled
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
