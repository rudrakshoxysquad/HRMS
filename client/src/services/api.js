import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

export const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function setAuthToken(token) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

export function setOrganizationHeader(orgId) {
  if (orgId) {
    api.defaults.headers.common['X-Organization-Id'] = orgId;
  } else {
    delete api.defaults.headers.common['X-Organization-Id'];
  }
}

export default api;
