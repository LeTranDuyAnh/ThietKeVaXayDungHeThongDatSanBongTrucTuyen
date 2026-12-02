
import http from 'k6/http';
import { check, sleep } from 'k6';

// ==========================================
// CẤU HÌNH KIỂM THỬ
// ==========================================

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:5000';
const YARD_ID = __ENV.YARD_ID || 'SAN001';
const SUB_FIELD_ID = __ENV.SUB_FIELD_ID || 'SF001';
const DATE = __ENV.DATE || '27/11/2026';

export const options = {
  vus: Number(__ENV.VUS || 10),
  duration: __ENV.DURATION || '1m',

  // Các chỉ số thống kê cần xuất
  summaryTrendStats: [
    'avg',
    'min',
    'med',
    'max',
    'p(90)',
    'p(95)',
    'p(99)'
  ],

  // Điều kiện đánh giá
  thresholds: {
    http_req_duration: ['p(95)<2000'],
    http_req_failed: ['rate<0.01']
  }
};

// ==========================================
// KIỂM THỬ API GET KHUNG GIỜ
// ==========================================

export default function () {
  const url =
    `${BASE_URL}/api/bookings/slots` +
    `?yardId=${encodeURIComponent(YARD_ID)}` +
    `&subFieldId=${encodeURIComponent(SUB_FIELD_ID)}` +
    `&date=${encodeURIComponent(DATE)}`;

  const response = http.get(url, {
    headers: {
      Accept: 'application/json'
    },
    tags: {
      scenario: 'GET_BOOKING_SLOTS'
    }
  });

  let responseBody = null;

  try {
    responseBody = response.json();
  } catch (error) {
    responseBody = null;
  }

  check(response, {
    'HTTP status is 200': (r) => r.status === 200,
    'API returns success true': () =>
      responseBody !== null && responseBody.success === true
  });

  sleep(1);
}
