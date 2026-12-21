// Pequeno invólucro de libjxl (BSD-3-Clause) para o navegador.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <jxl/encode.h>
#include <jxl/decode.h>
#include <emscripten.h>

static uint8_t* g_out = NULL;
static size_t g_out_len = 0;
static uint32_t g_w = 0, g_h = 0;

static void set_out(uint8_t* p, size_t n) { if (g_out) free(g_out); g_out = p; g_out_len = n; }

EMSCRIPTEN_KEEPALIVE uint8_t* jw_out(void) { return g_out; }
EMSCRIPTEN_KEEPALIVE size_t jw_out_len(void) { return g_out_len; }
EMSCRIPTEN_KEEPALIVE uint32_t jw_w(void) { return g_w; }
EMSCRIPTEN_KEEPALIVE uint32_t jw_h(void) { return g_h; }
EMSCRIPTEN_KEEPALIVE void* jw_alloc(size_t n) { return malloc(n); }
EMSCRIPTEN_KEEPALIVE void jw_free(void* p) { free(p); }
EMSCRIPTEN_KEEPALIVE void jw_release(void) { set_out(NULL, 0); }

static int drain(JxlEncoder* enc) {
  size_t cap = 1 << 16, len = 0;
  uint8_t* buf = (uint8_t*)malloc(cap);
  if (!buf) return 20;
  JxlEncoderStatus st;
  do {
    uint8_t* next = buf + len;
    size_t avail = cap - len;
    st = JxlEncoderProcessOutput(enc, &next, &avail);
    len = next - buf;
    if (st == JXL_ENC_NEED_MORE_OUTPUT) {
      cap *= 2;
      uint8_t* nb = (uint8_t*)realloc(buf, cap);
      if (!nb) { free(buf); return 20; }
      buf = nb;
    }
  } while (st == JXL_ENC_NEED_MORE_OUTPUT);
  if (st != JXL_ENC_SUCCESS) { free(buf); return 21; }
  set_out(buf, len);
  return 0;
}

// Transcodificação sem perdas de JPEG. keep_meta=1 guarda EXIF/XMP e permite reconstruir o JPEG idêntico.
EMSCRIPTEN_KEEPALIVE int jw_encode_jpeg(const uint8_t* data, size_t len, int effort, int keep_meta) {
  JxlEncoder* enc = JxlEncoderCreate(NULL);
  if (!enc) return 10;
  int rc = 0;
  JxlEncoderFrameSettings* fs = JxlEncoderFrameSettingsCreate(enc, NULL);
  if (JxlEncoderFrameSettingsSetOption(fs, JXL_ENC_FRAME_SETTING_EFFORT, effort) != JXL_ENC_SUCCESS) { rc = 11; goto done; }
  if (keep_meta) {
    if (JxlEncoderStoreJPEGMetadata(enc, JXL_TRUE) != JXL_ENC_SUCCESS) { rc = 12; goto done; }
  } else {
    JxlEncoderFrameSettingsSetOption(fs, JXL_ENC_FRAME_SETTING_JPEG_KEEP_EXIF, 0);
    JxlEncoderFrameSettingsSetOption(fs, JXL_ENC_FRAME_SETTING_JPEG_KEEP_XMP, 0);
  }
  if (JxlEncoderAddJPEGFrame(fs, data, len) != JXL_ENC_SUCCESS) { rc = 13; goto done; }
  JxlEncoderCloseInput(enc);
  rc = drain(enc);
done:
  JxlEncoderDestroy(enc);
  return rc;
}

// Codifica pixels RGBA 8 bits. distance<=0 => sem perdas de pixels.
EMSCRIPTEN_KEEPALIVE int jw_encode_rgba(const uint8_t* rgba, uint32_t w, uint32_t h, float distance, int effort, int has_alpha) {
  JxlEncoder* enc = JxlEncoderCreate(NULL);
  if (!enc) return 10;
  int rc = 0;
  JxlBasicInfo bi;
  JxlEncoderInitBasicInfo(&bi);
  bi.xsize = w; bi.ysize = h;
  bi.bits_per_sample = 8; bi.exponent_bits_per_sample = 0;
  bi.uses_original_profile = distance <= 0 ? JXL_TRUE : JXL_FALSE;
  bi.num_color_channels = 3;
  if (has_alpha) { bi.num_extra_channels = 1; bi.alpha_bits = 8; bi.alpha_exponent_bits = 0; }
  if (JxlEncoderSetBasicInfo(enc, &bi) != JXL_ENC_SUCCESS) { rc = 14; goto done; }
  JxlColorEncoding ce;
  JxlColorEncodingSetToSRGB(&ce, JXL_FALSE);
  if (JxlEncoderSetColorEncoding(enc, &ce) != JXL_ENC_SUCCESS) { rc = 15; goto done; }
  if (has_alpha) {
    JxlExtraChannelInfo ei;
    JxlEncoderInitExtraChannelInfo(JXL_CHANNEL_ALPHA, &ei);
    ei.bits_per_sample = 8;
    if (JxlEncoderSetExtraChannelInfo(enc, 0, &ei) != JXL_ENC_SUCCESS) { rc = 16; goto done; }
  }
  JxlEncoderFrameSettings* fs = JxlEncoderFrameSettingsCreate(enc, NULL);
  JxlEncoderFrameSettingsSetOption(fs, JXL_ENC_FRAME_SETTING_EFFORT, effort);
  if (distance <= 0) {
    if (JxlEncoderSetFrameLossless(fs, JXL_TRUE) != JXL_ENC_SUCCESS) { rc = 17; goto done; }
  } else {
    if (JxlEncoderSetFrameDistance(fs, distance) != JXL_ENC_SUCCESS) { rc = 17; goto done; }
  }
  uint8_t* rgb = NULL;
  const uint8_t* src = rgba; size_t src_len = (size_t)w * h * 4;
  JxlPixelFormat pf = {4, JXL_TYPE_UINT8, JXL_NATIVE_ENDIAN, 0};
  if (!has_alpha) {
    rgb = (uint8_t*)malloc((size_t)w * h * 3);
    if (!rgb) { rc = 20; goto done; }
    for (size_t i = 0, n = (size_t)w * h; i < n; i++) { rgb[i*3] = rgba[i*4]; rgb[i*3+1] = rgba[i*4+1]; rgb[i*3+2] = rgba[i*4+2]; }
    src = rgb; src_len = (size_t)w * h * 3; pf.num_channels = 3;
  }
  JxlEncoderStatus fst = JxlEncoderAddImageFrame(fs, &pf, src, src_len);
  if (rgb) free(rgb);
  if (fst != JXL_ENC_SUCCESS) { rc = 18; goto done; }
  JxlEncoderCloseInput(enc);
  rc = drain(enc);
done:
  JxlEncoderDestroy(enc);
  return rc;
}

// Decodifica JXL para RGBA 8 bits (usado na prévia e na verificação).
EMSCRIPTEN_KEEPALIVE int jw_decode_rgba(const uint8_t* data, size_t len) {
  JxlDecoder* dec = JxlDecoderCreate(NULL);
  if (!dec) return 30;
  int rc = 0;
  uint8_t* pix = NULL; size_t pix_len = 0;
  JxlPixelFormat pf = {4, JXL_TYPE_UINT8, JXL_NATIVE_ENDIAN, 0};
  if (JxlDecoderSubscribeEvents(dec, JXL_DEC_BASIC_INFO | JXL_DEC_FULL_IMAGE) != JXL_DEC_SUCCESS) { rc = 31; goto done; }
  JxlDecoderSetInput(dec, data, len);
  JxlDecoderCloseInput(dec);
  for (;;) {
    JxlDecoderStatus st = JxlDecoderProcessInput(dec);
    if (st == JXL_DEC_BASIC_INFO) {
      JxlBasicInfo bi;
      if (JxlDecoderGetBasicInfo(dec, &bi) != JXL_DEC_SUCCESS) { rc = 32; goto done; }
      g_w = bi.xsize; g_h = bi.ysize;
    } else if (st == JXL_DEC_NEED_IMAGE_OUT_BUFFER) {
      if (JxlDecoderImageOutBufferSize(dec, &pf, &pix_len) != JXL_DEC_SUCCESS) { rc = 33; goto done; }
      pix = (uint8_t*)malloc(pix_len);
      if (!pix) { rc = 20; goto done; }
      if (JxlDecoderSetImageOutBuffer(dec, &pf, pix, pix_len) != JXL_DEC_SUCCESS) { rc = 34; goto done; }
    } else if (st == JXL_DEC_FULL_IMAGE) {
      // continua até SUCCESS
    } else if (st == JXL_DEC_SUCCESS) {
      break;
    } else { rc = 35; goto done; }
  }
  set_out(pix, pix_len); pix = NULL;
done:
  if (pix) free(pix);
  JxlDecoderDestroy(dec);
  return rc;
}

// Reconstrói o JPEG original a partir de um JXL transcodificado.
EMSCRIPTEN_KEEPALIVE int jw_reconstruct_jpeg(const uint8_t* data, size_t len) {
  JxlDecoder* dec = JxlDecoderCreate(NULL);
  if (!dec) return 30;
  int rc = 0;
  size_t cap = 1 << 20; uint8_t* buf = (uint8_t*)malloc(cap);
  if (JxlDecoderSubscribeEvents(dec, JXL_DEC_JPEG_RECONSTRUCTION | JXL_DEC_FULL_IMAGE) != JXL_DEC_SUCCESS) { rc = 31; goto done; }
  JxlDecoderSetInput(dec, data, len);
  JxlDecoderCloseInput(dec);
  int started = 0;
  for (;;) {
    JxlDecoderStatus st = JxlDecoderProcessInput(dec);
    if (st == JXL_DEC_JPEG_RECONSTRUCTION) {
      started = 1;
      JxlDecoderSetJPEGBuffer(dec, buf, cap);
    } else if (st == JXL_DEC_JPEG_NEED_MORE_OUTPUT) {
      size_t left = JxlDecoderReleaseJPEGBuffer(dec);
      size_t used = cap - left;
      cap *= 2; buf = (uint8_t*)realloc(buf, cap);
      JxlDecoderSetJPEGBuffer(dec, buf + used, cap - used);
    } else if (st == JXL_DEC_FULL_IMAGE) {
    } else if (st == JXL_DEC_SUCCESS) {
      break;
    } else { rc = 35; goto done; }
  }
  if (!started) { rc = 36; goto done; }
  size_t left = JxlDecoderReleaseJPEGBuffer(dec);
  set_out(buf, cap - left); buf = NULL;
done:
  if (buf) free(buf);
  JxlDecoderDestroy(dec);
  return rc;
}
