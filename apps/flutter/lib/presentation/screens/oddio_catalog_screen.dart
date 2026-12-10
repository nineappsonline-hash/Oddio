import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../domain/services/oddio_catalog.dart';
import '../../models/song.dart';
import '../../providers/providers.dart';
import '../../l10n/l10n.dart';
import '../components/app_feedback.dart';
import '../tokens/app_tokens.dart';

class OddioCatalogScreen extends ConsumerStatefulWidget {
  const OddioCatalogScreen({super.key, this.scrollController});
  final ScrollController? scrollController;
  @override
  ConsumerState<OddioCatalogScreen> createState() => _OddioCatalogScreenState();
}

class _OddioCatalogScreenState extends ConsumerState<OddioCatalogScreen> {
  final query = TextEditingController();
  late Future<List<Song>> tracks = OddioCatalog.tracks();
  void reload() => setState(() => tracks = OddioCatalog.tracks(query.text));
  @override
  void dispose() {
    query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(AppTokens.s4),
              child: Row(
                children: [
                  Image.asset('assets/app_icon.png',
                      width: (AppTokens.s5 + AppTokens.s4),
                      height: (AppTokens.s5 + AppTokens.s4)),
                  const SizedBox(width: AppTokens.s3),
                  Expanded(
                    child: TextField(
                      controller: query,
                      decoration: InputDecoration(
                        labelText: context.l10n.oddioSearch,
                      ),
                      onSubmitted: (_) => reload(),
                    ),
                  ),
                  IconButton(
                    tooltip: context.l10n.oddioSearch,
                    icon: const Icon(Icons.search),
                    onPressed: reload,
                  ),
                ],
              ),
            ),
            Expanded(
              child: FutureBuilder<List<Song>>(
                future: tracks,
                builder: (context, snapshot) {
                  if (snapshot.connectionState != ConnectionState.done) {
                    return const Center(child: CircularProgressIndicator());
                  }
                  if (snapshot.hasError) {
                    return Center(
                      child: TextButton(
                        onPressed: reload,
                        child: Text(context.l10n.oddioRetry),
                      ),
                    );
                  }
                  final songs = snapshot.data ?? [];
                  if (songs.isEmpty) {
                    return Center(
                        child: TextButton(
                            onPressed: reload,
                            child: Text(context.l10n.oddioEmpty)));
                  }
                  return RefreshIndicator(
                    onRefresh: () async {
                      reload();
                      await tracks;
                    },
                    child: ListView.builder(
                      controller: widget.scrollController,
                      physics: const AlwaysScrollableScrollPhysics(),
                      itemCount: songs.length,
                      itemBuilder: (context, index) {
                        final song = songs[index];
                        return ListTile(
                          leading: song.coverUrl == null
                              ? const Icon(Icons.music_note)
                              : Image.network(
                                  song.coverUrl!,
                                  width: (AppTokens.s5 * 2),
                                  height: (AppTokens.s5 * 2),
                                  fit: BoxFit.cover,
                                  errorBuilder: (_, __, ___) =>
                                      const Icon(Icons.music_note),
                                ),
                          title: Text(song.title),
                          subtitle: Text(song.artist),
                          onTap: () async {
                            try {
                              await ref
                                  .read(userDataProvider.notifier)
                                  .cacheRemoteSongs(songs);
                              if (!mounted) return;
                              await ref
                                  .read(audioPlayerManagerProvider)
                                  .playSong(song, contextQueue: songs);
                            } catch (_) {
                              if (context.mounted) {
                                appSnack(
                                    context, context.l10n.oddioPlaybackError);
                              }
                            }
                          },
                        );
                      },
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      );
}
