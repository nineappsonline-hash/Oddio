import 'dart:convert';

import '../../data/rust/native_command.dart';
import '../../models/song.dart';
import '../../services/shared_http_client.dart';

class OddioCatalog {
  static final origin = Uri.parse('https://oddio.online');
  static Future<Map<String, dynamic>> _request(
    String path, {
    bool post = false,
  }) async {
    final request = await SharedHttpClient.instance
        .openUrl(post ? 'POST' : 'GET', origin.resolve(path))
        .timeout(const Duration(seconds: 15));
    request.headers.set('Accept', 'application/json');
    request.headers.set('Origin', origin.origin);
    request.headers.set('User-Agent', 'Oddio/1.0');
    final response = await request.close().timeout(const Duration(seconds: 20));
    final text = await utf8.decoder
        .bind(response)
        .join()
        .timeout(const Duration(seconds: 20));
    if (response.statusCode != 200) {
      throw StateError('Oddio HTTP ${response.statusCode}');
    }
    final result = runCoreCommand('oddio', {'body': jsonDecode(text)});
    if (result['error'] == true) throw StateError('Oddio API error');
    return result;
  }

  static Uri asset(String path) {
    final uri = origin.resolve(path);
    if (uri.scheme != 'https' || uri.userInfo.isNotEmpty) {
      throw StateError('Invalid media URL');
    }
    return uri;
  }

  static Future<List<Song>> tracks([String query = '']) async {
    final items = <dynamic>[];
    final seenCursors = <String>{};
    String? cursor;
    do {
      final parameters = {
        'q': query.trim(),
        'limit': '50',
        if (cursor != null) 'cursor': cursor
      };
      final response = await _request(
          '/api/search?${Uri(queryParameters: parameters).query}');
      items.addAll(response['tracks'] as List);
      cursor = response['nextCursor'] as String?;
      if (cursor != null && !seenCursors.add(cursor)) {
        throw StateError('Repeated Oddio pagination cursor');
      }
    } while (cursor != null);
    return items.map((item) {
      final song = Song.fromJson(Map<String, dynamic>.from(item as Map));
      return song.coverUrl == null || song.coverUrl!.isEmpty
          ? song
          : song.copyWith(coverUrl: asset(song.coverUrl!).toString());
    }).toList();
  }

  static Future<Uri> authorize(String id) async {
    final response = await _request(
      '/api/tracks/${Uri.encodeComponent(id)}/playback',
      post: true,
    );
    return asset(response['streamUrl'] as String);
  }
}
