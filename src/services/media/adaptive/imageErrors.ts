const messages = {
  IMAGE_EMPTY: 'Tệp ảnh không có dữ liệu.',
  IMAGE_READ_FAILED: 'Thiết bị chưa cung cấp được dữ liệu ảnh.',
  IMAGE_READ_INCOMPLETE: 'Dữ liệu ảnh nhận được chưa đầy đủ.',
  IMAGE_READ_TIMEOUT: 'Đọc ảnh hết thời gian chờ.',
  IMAGE_UNSUPPORTED_FORMAT: 'Thiết bị chưa hỗ trợ định dạng ảnh này.',
  IMAGE_FILE_LIMIT: 'Tệp ảnh vượt giới hạn 20 MiB.',
  IMAGE_FORMAT_INVALID: 'Dữ liệu ảnh không hợp lệ hoặc sai định dạng.',
  IMAGE_DECODE_FAILED: 'Thiết bị không mở được ảnh.',
  IMAGE_DIMENSIONS_INVALID: 'Kích thước ảnh không hợp lệ hoặc vượt 60 megapixel.',
  IMAGE_OPTIMIZE_LIMIT: 'Ảnh không đạt đồng thời yêu cầu dung lượng và chất lượng.',
  IMAGE_OPTIMIZE_FAILED: 'Không thể tối ưu ảnh này.',
  IMAGE_PREVIEW_FAILED: 'Không thể tạo ảnh xem trước.',
} as const;

export type ImageInputCode = keyof typeof messages;

export function imageError(code: ImageInputCode) {
  return Object.assign(new Error(messages[code]), { code });
}

export function imageIssue(error: unknown, fallback: ImageInputCode = 'IMAGE_OPTIMIZE_FAILED') {
  const code = typeof error === 'object' && error !== null && 'code' in error
    && typeof error.code === 'string' && Object.hasOwn(messages, error.code)
    ? error.code as ImageInputCode : fallback;
  return { code, message: messages[code] };
}
