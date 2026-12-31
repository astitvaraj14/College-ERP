import axios from 'axios';
import { emitSyncEvent } from './hooks/useRealtimeSync';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

const API_ORIGIN = (() => {
  if (/^https?:\/\//i.test(API_BASE)) {
    try {
      return new URL(API_BASE).origin;
    } catch {
      return '';
    }
  }
  return '';
})();

/**
 * Resolve backend media URLs across both Vite proxy (/api/media/...) and
 * split deployments where VITE_API_URL points to a separate backend origin.
 */
export function resolveMediaUrl(url) {
  if (!url || /^https?:\/\//i.test(url) || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  if (API_ORIGIN && url.startsWith('/')) {
    return `${API_ORIGIN}${url}`;
  }
  return url;
}

const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Attach JWT token & handle FormData multipart headers cleanly
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }
  return config;
});

// Auto-refresh on 401 & broadcast real-time sync on mutations
api.interceptors.response.use(
  (response) => {
    const method = (response.config?.method || '').toLowerCase();
    const url = response.config?.url || '';
    if (['post', 'put', 'patch', 'delete'].includes(method) && !url.includes('/auth/login') && !url.includes('/auth/refresh')) {
      emitSyncEvent(url);
    }
    return response;
  },
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry) {
      original._retry = true;
      const refresh = localStorage.getItem('refresh_token');
      if (refresh) {
        try {
          const { data } = await axios.post(`${API_BASE}/auth/refresh/`, { refresh });
          localStorage.setItem('access_token', data.access);
          if (data.refresh) localStorage.setItem('refresh_token', data.refresh);
          original.headers.Authorization = `Bearer ${data.access}`;
          return api(original);
        } catch {
          localStorage.removeItem('access_token');
          localStorage.removeItem('refresh_token');
          localStorage.removeItem('user');
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

export default api;

// ─── Auth ──────────────────────────────────────────────────────────────
export const authAPI = {
  login: (usn, password) => api.post('/auth/login/', { usn, password }),
  register: (data) => api.post('/auth/register/', data),
  me: () => api.get('/auth/me/'),
  updateProfile: (data) => api.patch('/auth/me/', data),
  refresh: (refresh) => api.post('/auth/refresh/', { refresh }),
};

// ─── Departments ───────────────────────────────────────────────────────
export const departmentAPI = {
  list: () => api.get('/departments/'),
  create: (data) => api.post('/departments/', data),
  update: (id, data) => api.put(`/departments/${id}/`, data),
  delete: (id) => api.delete(`/departments/${id}/`),
};

// ─── Users ─────────────────────────────────────────────────────────────
export const userAPI = {
  list: (params) => api.get('/users/', { params }),
  get: (id) => api.get(`/users/${id}/`),
  approve: (id, data) => api.post(`/users/${id}/approve/`, data),
  assignSubjects: (id, data) => api.post(`/users/${id}/assign_subjects/`, data),
  bulkPromote: (data) => api.post('/users/bulk_promote/', data),
  update: (id, data) => api.patch(`/users/${id}/`, data),
  delete: (id) => api.delete(`/users/${id}/`),
};

// ─── Subjects ──────────────────────────────────────────────────────────
export const subjectAPI = {
  list: (params) => api.get('/subjects/', { params }),
  get: (id) => api.get(`/subjects/${id}/`),
  create: (data) => api.post('/subjects/', data),
  update: (id, data) => api.put(`/subjects/${id}/`, data),
  delete: (id) => api.delete(`/subjects/${id}/`),
  setIaScale: (id, iaReducedTo) => api.post(`/subjects/${id}/set_ia_scale/`, { ia_reduced_to: iaReducedTo }),
};

// ─── Course Outcomes ───────────────────────────────────────────────────
export const coAPI = {
  list: (params) => api.get('/course-outcomes/', { params }),
  create: (data) => api.post('/course-outcomes/', data),
  update: (id, data) => api.put(`/course-outcomes/${id}/`, data),
  delete: (id) => api.delete(`/course-outcomes/${id}/`),
  mappings: (params) => api.get('/co-mappings/', { params }),
  createMapping: (data) => api.post('/co-mappings/', data),
};

// ─── Attendance ────────────────────────────────────────────────────────
export const attendanceAPI = {
  list: (params) => api.get('/attendance/', { params }),
  bulkUpdate: (records) => api.post('/attendance/bulk_update/', { records }),
};

export const dailyAttendanceAPI = {
  list: (params) => api.get('/daily-attendance/', { params }),
  markDaily: (data) => api.post('/daily-attendance/mark_daily/', data),
};

// ─── Marks ─────────────────────────────────────────────────────────────
export const marksAPI = {
  list: (params) => api.get('/marks/', { params }),
  get: (id) => api.get(`/marks/${id}/`),
  create: (data) => api.post('/marks/', data),
  update: (id, data) => api.patch(`/marks/${id}/`, data),
  bulkSave: (marks) => api.post('/marks/bulk_save/', { marks }),
  publish: (data) => api.post('/marks/publish/', data),
};

// ─── Import ────────────────────────────────────────────────────────────
export const importAPI = {
  pdf: (formData) => api.post('/import/pdf/', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  csv: (formData) => api.post('/import/csv/', formData, { headers: { 'Content-Type': 'multipart/form-data' } }),
  commit: (data) => api.post('/import/commit/', data),
  csvTemplate: () => api.get('/import/csv-template/', { responseType: 'blob' }),
};

// ─── Analytics ─────────────────────────────────────────────────────────
export const analyticsAPI = {
  teacherSubject: (params) => api.get('/analytics/teacher/', { params }),
  adminDepartment: (params) => api.get('/analytics/admin/', { params }),
  dashboard: () => api.get('/analytics/dashboard/'),
};

// ─── Student ───────────────────────────────────────────────────────────
export const studentAPI = {
  results: () => api.get('/student/results/'),
  leaderboard: (params) => api.get('/student/leaderboard/', { params }),
  whatif: (simulations) => api.post('/student/whatif/', { simulations }),
  aiAssistant: (question) => api.post('/student/ai-assistant/', { question }),
};

// ─── Queries ───────────────────────────────────────────────────────────
export const queryAPI = {
  list: (params) => api.get('/queries/', { params }),
  create: (data) => api.post('/queries/', data),
  reply: (id, data) => api.post(`/queries/${id}/reply/`, data),
  update: (id, data) => api.patch(`/queries/${id}/`, data),
};

// ─── Announcements ────────────────────────────────────────────────────
export const announcementAPI = {
  list: () => api.get('/announcements/'),
  create: (data) => api.post('/announcements/', data),
  update: (id, data) => api.patch(`/announcements/${id}/`, data),
  delete: (id) => api.delete(`/announcements/${id}/`),
};

// ─── Events ───────────────────────────────────────────────────────────
export const eventsAPI = {
  list: (params) => api.get('/events/', { params }),
  create: (data) => api.post('/events/', data),
  update: (id, data) => api.patch(`/events/${id}/`, data),
  delete: (id) => api.delete(`/events/${id}/`),
};

// ─── Course End Surveys ───────────────────────────────────────────────
export const courseSurveyAPI = {
  list: (params) => api.get('/course-surveys/', { params }),
  create: (data) => api.post('/course-surveys/', data),
  update: (id, data) => api.patch(`/course-surveys/${id}/`, data),
  delete: (id) => api.delete(`/course-surveys/${id}/`),
  submit: (id, data) => api.post(`/course-surveys/${id}/submit/`, data),
  responses: (id) => api.get(`/course-surveys/${id}/responses/`),
};

// ─── Electives ────────────────────────────────────────────────────────
export const electiveAPI = {
  list: (params) => api.get('/electives/', { params }),
  create: (data) => api.post('/electives/', data),
  update: (id, data) => api.patch(`/electives/${id}/`, data),
  delete: (id) => api.delete(`/electives/${id}/`),
  select: (id, optionId) => api.post(`/electives/${id}/select/`, { option_id: optionId }),
  rosters: (id) => api.get(`/electives/${id}/rosters/`),
};

// ─── SEE Exams & Hall Tickets ─────────────────────────────────────────
export const examAPI = {
  list: (params) => api.get('/exam-sessions/', { params }),
  create: (data) => api.post('/exam-sessions/', data),
  update: (id, data) => api.patch(`/exam-sessions/${id}/`, data),
  delete: (id) => api.delete(`/exam-sessions/${id}/`),
  addTimetable: (id, data) => api.post(`/exam-sessions/${id}/add_timetable/`, data),
  deleteTimetable: (id, entryId) => api.delete(`/exam-sessions/${id}/timetable/${entryId}/`),
  allotSeat: (id, data) => api.post(`/exam-sessions/${id}/allot_seat/`, data),
  autoAllotSeats: (id, data) => api.post(`/exam-sessions/${id}/auto_allot_seats/`, data),
  seats: (id) => api.get(`/exam-sessions/${id}/seats/`),
  hallTicket: (id, params) => api.get(`/exam-sessions/${id}/hall_ticket/`, { params }),
  uploadHallTicket: (id, formData) => api.post(`/exam-sessions/${id}/upload_hall_ticket/`, formData),
  verifyUploadedTicket: (id, data) => api.post(`/exam-sessions/${id}/verify_uploaded_ticket/`, data),
  verifyToken: (token) => api.get(`/exams/verify/${encodeURIComponent(token)}/`),
  verifyFile: (formData) => api.post('/exams/verify-file/', formData),
};

export async function downloadMediaFile(url, filename) {
  const res = await axios.get(resolveMediaUrl(url), { responseType: 'blob' });
  const contentType = res.headers?.['content-type'] || res.data?.type || '';
  if (contentType.includes('text/html')) {
    throw new Error('Server returned HTML instead of file bytes. Restart the preview server and retry.');
  }
  const blobUrl = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename || 'download';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}

// ─── System ────────────────────────────────────────────────────────────
export const systemAPI = {
  config: () => api.get('/system-config/'),
  updateConfig: (data) => api.put('/system-config/', data),
  logs: (params) => api.get('/system-logs/', { params }),
};

export const notificationsAPI = {
  summary: (params) => api.get('/notifications/summary/', { params }),
};

// ─── Audit Logs ────────────────────────────────────────────────────────
export const auditAPI = {
  list: (params) => api.get('/audit-logs/', { params }),
};
