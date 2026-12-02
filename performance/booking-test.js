
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Counter } from 'k6/metrics';

// ======================================================
// 1. CONFIGURATION
// ======================================================

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:5000';

const YARD_ID = __ENV.YARD_ID || 'SAN001';
const SUB_FIELD_ID = __ENV.SUB_FIELD_ID || 'SF001';

const AUTH_TOKEN = __ENV.AUTH_TOKEN;

const BASE_DATE = __ENV.DATE || '27/11/2026';
const RUN_OFFSET_DAYS = Number(__ENV.RUN_OFFSET_DAYS || 0);

// Không chạy nếu chưa cung cấp JWT.
if (!AUTH_TOKEN) {
  throw new Error(
    'Thiếu AUTH_TOKEN. Hãy thiết lập JWT trong PowerShell trước khi chạy k6.'
  );
}

// ======================================================
// 2. CUSTOM METRICS
// ======================================================

const bookingCreated = new Counter('booking_created');
const bookingConflict = new Counter('booking_conflict');
const unexpectedStatus = new Counter('unexpected_status');

const unexpectedErrorRate = new Rate('unexpected_error_rate');
const bookingSuccessRate = new Rate('booking_success_rate');

// ======================================================
// 3. K6 OPTIONS
// ======================================================

export const options = {
  vus: Number(__ENV.VUS || 10),

  duration: __ENV.DURATION || '1m',

  // 201 và 409 là hai kết quả được phân loại riêng.
  // 409 là xung đột nghiệp vụ, không tự động tính
  // là lỗi HTTP trong http_req_failed.
  //
  // Tuy nhiên, 409 vẫn được ghi nhận riêng để đánh giá.
  thresholds: {
    http_req_duration: ['p(95)<2000'],
    http_req_failed: ['rate<0.01'],
    unexpected_error_rate: ['rate<0.01']
  },

  summaryTrendStats: [
    'avg',
    'min',
    'med',
    'max',
    'p(90)',
    'p(95)',
    'p(99)'
  ]
};

// Phân loại status 201 và 409 là các phản hồi
// được dự kiến trong bài kiểm thử.
http.setResponseCallback(
  http.expectedStatuses(201, 409)
);

// ======================================================
// 4. GENERATE BOOKING DATE
// ======================================================

function generateDate(baseDate, offsetDays) {
  const parts = baseDate.split('/');

  if (parts.length !== 3) {
    throw new Error('DATE phải có định dạng DD/MM/YYYY.');
  }

  const day = Number(parts[0]);
  const month = Number(parts[1]);
  const year = Number(parts[2]);

  const date = new Date(
    Date.UTC(year, month - 1, day)
  );

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new Error('DATE không phải ngày hợp lệ.');
  }

  date.setUTCDate(
    date.getUTCDate() + offsetDays
  );

  const d = String(date.getUTCDate()).padStart(2, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const y = date.getUTCFullYear();

  return `${d}/${m}/${y}`;
}

// ======================================================
// 5. GENERATE SLOT
// ======================================================

// Mỗi sân có 34 slot 30 phút:
// 06:00, 06:30 ... 22:30.
//
// Không sử dụng 23:30 vì Booking Service không hỗ trợ
// thời gian kết thúc 24:00.

function generateSlot(index) {
  const slotIndex = index % 34;

  const hour = 6 + Math.floor(slotIndex / 2);
  const minute = slotIndex % 2 === 0 ? '00' : '30';

  return (
    String(hour).padStart(2, '0') +
    ':' +
    minute
  );
}

// ======================================================
// 6. MAIN TEST
// ======================================================

export default function () {

  /*
   * Mỗi VU được phân một vùng ngày riêng.
   *
   * Mỗi 34 iteration sẽ chuyển sang ngày tiếp theo.
   * Điều này hạn chế việc các VU đặt trùng slot.
   *
   * RUN_OFFSET_DAYS cho phép thay đổi dữ liệu ngày
   * giữa các lần chạy kiểm thử.
   */

  const dateOffset =
    RUN_OFFSET_DAYS +
    (__VU - 1) * 100 +
    Math.floor(__ITER / 34);

  const bookingDate = generateDate(
    BASE_DATE,
    dateOffset
  );

  const slot = generateSlot(__ITER);

  const url = `${BASE_URL}/api/bookings`;

  const payload = JSON.stringify({
    yardId: YARD_ID,
    subFieldId: SUB_FIELD_ID,
    date: bookingDate,
    slots: [slot]
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'Authorization': `Bearer ${AUTH_TOKEN}`
    },

    tags: {
      scenario: 'POST_BOOKING'
    },

    timeout: '30s'
  };

  
const response = http.post(
  url,
  payload,
  params
);

// DEBUG: In kết quả của request đầu tiên
if (__VU === 1 && __ITER === 0) {
  console.log('========== DEBUG POST BOOKING ==========');
  console.log(`HTTP STATUS: ${response.status}`);
  console.log(`RESPONSE BODY: ${response.body}`);
  console.log('========================================');
}


  // ====================================================
  // 7. CLASSIFY RESPONSE
  // ====================================================

  const isCreated = response.status === 201;
  const isConflict = response.status === 409;

  bookingCreated.add(isCreated);
  bookingConflict.add(isConflict);

  unexpectedStatus.add(
    !isCreated && !isConflict
  );

  unexpectedErrorRate.add(
    !isCreated && !isConflict
  );

  bookingSuccessRate.add(isCreated);

  // ====================================================
  // 8. CHECK RESPONSE
  // ====================================================

  check(response, {
    'HTTP response is 201 or 409': (r) =>
      r.status === 201 || r.status === 409
  });

  // Nghỉ ngắn giữa các iteration để tránh
  // tạo tải quá mức ngoài kịch bản kiểm thử.
  sleep(0.2);
}
