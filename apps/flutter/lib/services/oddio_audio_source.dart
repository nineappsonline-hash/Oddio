// ignore_for_file: experimental_member_use
import 'dart:io';
import 'package:just_audio/just_audio.dart';
import '../domain/services/oddio_catalog.dart';
import 'shared_http_client.dart';

class OddioAudioSource extends StreamAudioSource {
  OddioAudioSource({required this.trackId, super.tag});
  final String trackId;

  @override
  Future<StreamAudioResponse> request([int? start, int? end]) async {
    final from = start ?? 0;
    if (from < 0 || (end != null && end <= from)) {
      throw ArgumentError('Invalid audio range');
    }
    // Renew at byte-request time, including seeks after a long pause.
    final uri = await OddioCatalog.authorize(trackId);
    final request =
        await SharedHttpClient.openUrl(SharedHttpClient.instance, uri);
    request.headers.set(
        HttpHeaders.rangeHeader, 'bytes=$from-${end == null ? '' : end - 1}');
    request.headers.set(HttpHeaders.userAgentHeader, 'Oddio/1.0');
    final response = await request.close().timeout(const Duration(seconds: 20));
    if (response.statusCode != 200 && response.statusCode != 206) {
      await response.drain<void>();
      throw StateError('Oddio stream HTTP ${response.statusCode}');
    }
    final range = response.headers.value(HttpHeaders.contentRangeHeader);
    final match = range == null
        ? null
        : RegExp(r'^bytes (\d+)-(\d+)/(\d+|\*)$').firstMatch(range);
    final offset = match == null ? 0 : int.parse(match[1]!);
    if (offset != from || (response.statusCode == 206 && match == null)) {
      await response.drain<void>();
      throw StateError('Invalid Oddio stream range');
    }
    final length = response.contentLength < 0 ? null : response.contentLength;
    final total = match == null ? length : int.tryParse(match[3]!);
    return StreamAudioResponse(
        sourceLength: total,
        contentLength: length,
        offset: offset,
        stream: response.timeout(const Duration(seconds: 30)),
        contentType: response.headers.contentType?.mimeType ?? 'audio/mpeg');
  }
}
