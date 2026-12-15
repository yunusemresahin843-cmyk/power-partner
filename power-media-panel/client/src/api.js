import axios from 'axios';

const api = axios.create({ baseURL: '/api', timeout: 30000 });

export const SESSION_KEY = 'pm_session_token';
export const USER_KEY = 'pm_user';

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(SESSION_KEY);
  if (token) config.headers['X-Session-Token'] = token;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && err.response?.data?.code === 'AUTH_REQUIRED') {
      window.dispatchEvent(new Event('pm-auth-expired'));
    }
    return Promise.reject(err);
  }
);

const d = (p) => p.then(res => res.data);

// Giriş & ekip
export const getAuthStatus = () => d(api.get('/auth/status'));
export const setupAdmin = (data) => d(api.post('/auth/setup', data));
export const login = (data) => d(api.post('/auth/login', data));
export const logout = () => d(api.post('/auth/logout'));
export const getMe = () => d(api.get('/auth/me'));
export const changeMyPassword = (data) => d(api.put('/auth/me/password', data));
export const getUsers = () => d(api.get('/auth/users'));
export const createUser = (data) => d(api.post('/auth/users', data));
export const updateUser = (id, data) => d(api.put(`/auth/users/${id}`, data));

// Operasyon
export const getAgencyMeta = () => d(api.get('/meta'));
export const saveAgencyGoal = (data) => d(api.put('/goal', data));
export const getAgencyDashboard = () => d(api.get('/dashboard'));
export const getMyDay = () => d(api.get('/my-day'));

export const getClients = (params) => d(api.get('/clients', { params }));
export const getClient = (id) => d(api.get(`/clients/${id}`));
export const createClient = (data) => d(api.post('/clients', data));
export const updateClient = (id, data) => d(api.put(`/clients/${id}`, data));
export const deleteClient = (id) => d(api.delete(`/clients/${id}`));

export const getAgencyTasks = (params) => d(api.get('/tasks', { params }));
export const createAgencyTask = (data) => d(api.post('/tasks', data));
export const updateAgencyTask = (id, data) => d(api.put(`/tasks/${id}`, data));
export const completeAgencyTask = (id, data) => d(api.post(`/tasks/${id}/complete`, data));
export const reopenAgencyTask = (id) => d(api.post(`/tasks/${id}/reopen`));
export const cancelAgencyTask = (id, reason) => d(api.post(`/tasks/${id}/cancel`, { reason }));
export const deleteAgencyTask = (id) => d(api.delete(`/tasks/${id}`));

export const getContentBoard = (date) => d(api.get('/content/board', { params: { date } }));
export const addContentLog = (data) => d(api.post('/content/log', data));
export const setPostingDays = (data) => d(api.put('/content/posting-days', data));
export const deleteContentLog = (id) => d(api.delete(`/content/log/${id}`));

// Editör günlük listesi & içerik takibi
export const getEditorDay = (params) => d(api.get('/editor/day', { params }));
export const toggleContent = (data) => d(api.post('/content/toggle', data));
export const getContentDay = (params) => d(api.get('/content/day', { params }));

// Çekim takvimi
export const getShoots = (params) => d(api.get('/shoots', { params }));

// Arama ekranı (Google Maps) & randevular
export const getSearchMeta = () => d(api.get('/search/meta'));
export const scanPlaces = (data) => d(api.post('/search/scan', data, { timeout: 90000 }));
export const getCallPool = (params) => d(api.get('/search/pool', { params }));
export const dialProspect = (id) => d(api.post(`/search/dial/${id}`));
export const logCall = (id, data) => d(api.post(`/search/call/${id}`, data));
export const addManualProspect = (data) => d(api.post('/search/manual', data));
export const getCallReport = (days) => d(api.get('/search/report', { params: { days } }));
export const getMyWork = (date) => d(api.get('/perf/my', { params: { date } }));
export const addWorkLog = (data) => d(api.post('/perf/log', data));
export const deleteWorkLog = (id) => d(api.delete(`/perf/log/${id}`));
export const getPerfReport = (days) => d(api.get('/perf/report', { params: { days } }));
export const getAppointments = () => d(api.get('/search/appointments'));
export const planAppointment = (id, data) => d(api.post(`/search/appointments/${id}/plan`, data));
export const getSearchSettings = () => d(api.get('/search/settings'));
export const saveSearchSettings = (data) => d(api.put('/search/settings', data));
export const testSearchKey = () => d(api.post('/search/settings/test', {}, { timeout: 20000 }));

// Satış adayları
export const getProspects = () => d(api.get('/prospects'));
export const getProspect = (id) => d(api.get(`/prospects/${id}`));
export const createProspect = (data) => d(api.post('/prospects', data));
export const updateProspect = (id, data) => d(api.put(`/prospects/${id}`, data));
export const addProspectNote = (id, data) => d(api.post(`/prospects/${id}/notes`, data));
export const deleteProspect = (id) => d(api.delete(`/prospects/${id}`));

export default api;
