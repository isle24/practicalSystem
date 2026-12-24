import { visitApi } from '../../../shared/baseVisitRecords';
import { request, backendUrl } from './client';
import { uploadFile } from './system';

export const visits = visitApi(request, uploadFile, backendUrl);
export const fetchBaseVisitOptions = (params, options) => visits.get('options', params, options?.signal);
export const fetchBaseVisits = (params, options) => visits.get('list', params, options?.signal);
export const fetchBaseVisitDetail = (id, options) => visits.get('detail', { id }, options?.signal);
export const assignBaseVisit = payload => visits.post('assign', payload);
export const scheduleBaseVisit = payload => visits.post('schedule', payload);
export const cancelBaseVisit = payload => visits.post('cancel', payload);
export const deleteBaseVisit = payload => visits.post('delete', payload);
