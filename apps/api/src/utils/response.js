/**
 * Standardized API response helpers.
 */

function success(res, data = null, message = null, statusCode = 200) {
  const response = { success: true };
  if (data !== null) response.data = data;
  if (message) response.message = message;
  return res.status(statusCode).json(response);
}

function error(res, message, statusCode = 500, details = null) {
  const response = { success: false, error: message };
  if (details) response.details = details;
  return res.status(statusCode).json(response);
}

function paginated(res, data, total, page, limit) {
  return res.json({
    success: true,
    data,
    pagination: {
      total,
      page: parseInt(page) || 1,
      limit: parseInt(limit) || 20,
      pages: Math.ceil(total / (parseInt(limit) || 20)),
    },
  });
}

module.exports = { success, error, paginated };
