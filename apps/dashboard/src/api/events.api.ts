import type { EventQuery, EventReviewInput, EventRow, Page2 } from '@/types/api';
import { endpoints } from './endpoints';
import { dual, request } from './client';
import * as repo from '@/services/repositories/events.repo';

export const eventsApi = {
  list: dual(repo.listEvents, (q: EventQuery = {}) => request<Page2<EventRow>>({ method: 'GET', url: endpoints.events.list, params: q })),
  get: dual(repo.getEvent, (id: string) => request<EventRow>({ method: 'GET', url: `${endpoints.events.list}/${id}` })),
  review: dual(repo.reviewEvent, (id: string, d: EventReviewInput) => request<EventRow>({ method: 'PATCH', url: endpoints.events.review(id), data: d })),
};
