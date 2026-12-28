#include <stdio.h>
#include "lame.h"
#include "MP3.h"

// The Web Audio renderer writes interleaved signed 16-bit stereo at 44.1 kHz.
int drift_mp3(const char *pcm, const char *target, int bitrate) {
    FILE *in = fopen(pcm, "rb");
    FILE *out = fopen(target, "wb+");
    lame_t encoder = lame_init();
    short samples[8192];
    unsigned char bytes[16384];
    int result = -1;
    if (!in || !out || !encoder) goto done;
    lame_set_num_channels(encoder, 2);
    lame_set_in_samplerate(encoder, 44100);
    lame_set_out_samplerate(encoder, 44100);
    lame_set_brate(encoder, bitrate);
    lame_set_quality(encoder, 2);
    if (lame_init_params(encoder) < 0) goto done;
    for (;;) {
        size_t frames = fread(samples, 4, 4096, in);
        if (ferror(in)) goto done;
        int count = frames ? lame_encode_buffer_interleaved(encoder, samples, (int)frames, bytes, sizeof(bytes))
                           : lame_encode_flush(encoder, bytes, sizeof(bytes));
        if (count < 0 || fwrite(bytes, 1, count, out) != (size_t)count) goto done;
        if (!frames) break;
    }
    lame_mp3_tags_fid(encoder, out);
    if (!ferror(out)) result = 0;
done:
    if (encoder) lame_close(encoder);
    if (in) fclose(in);
    if (out && fclose(out)) result = -1;
    return result;
}
