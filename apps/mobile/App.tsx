import React, { useState } from 'react';
import { Linking, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

type Tab = 'Home' | 'Search' | 'Library';
const colors = { bg: '#090c0d', surface: '#12191b', surface2: '#172326', accent: '#1b5960', accentLight: '#78b7bc', text: '#f5f7f7', muted: '#98a5a7', border: '#253539' };
const tabs: Tab[] = ['Home', 'Search', 'Library'];

export default function App() {
  const [tab, setTab] = useState<Tab>('Home');
  const [query, setQuery] = useState('');
  const openOddio = () => Linking.openURL('https://oddio.online');
  return (
    <SafeAreaView style={styles.root}>
      <StatusBar barStyle="light-content" />
      <View style={styles.header}><View><Text style={styles.brand}>oddio<Text style={styles.brandDot}>●</Text></Text><Text style={styles.tagline}>Your sound. Your world.</Text></View><View style={styles.avatar}><Text style={styles.avatarText}>O</Text></View></View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {tab === 'Home' ? <>
          <Text style={styles.eyebrow}>WELCOME TO ODDIO</Text>
          <Text style={styles.hero}>Discover a new{ '\n' }dimension of <Text style={styles.highlight}>sound.</Text></Text>
          <Text style={styles.description}>A native listening experience is taking shape. Your favorite AI music and podcasts will live here.</Text>
          <TouchableOpacity style={styles.primaryButton} onPress={openOddio} accessibilityRole="button"><Text style={styles.primaryLabel}>Explore Oddio ↗</Text></TouchableOpacity>
          <Text style={styles.sectionTitle}>Made for listening</Text>
          <View style={styles.card}><Text style={styles.cardIcon}>♫</Text><View style={styles.cardCopy}><Text style={styles.cardTitle}>Music</Text><Text style={styles.cardSubtitle}>Discover original AI-powered tracks</Text></View></View>
          <View style={styles.card}><Text style={styles.cardIcon}>◉</Text><View style={styles.cardCopy}><Text style={styles.cardTitle}>Podcasts</Text><Text style={styles.cardSubtitle}>Stories, voices and series</Text></View></View>
        </> : tab === 'Search' ? <>
          <Text style={styles.sectionTitle}>Search</Text><TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="Artists, songs, podcasts..." placeholderTextColor={colors.muted} autoCapitalize="none" accessibilityLabel="Search Oddio" />
          <Text style={styles.description}>Search will connect to Oddio's live catalog after the mobile API is integrated.</Text>
        </> : <>
          <Text style={styles.sectionTitle}>Your Library</Text>
          <Text style={styles.description}>Your playlists, likes and saved podcasts will appear here when native sign-in is connected.</Text>
        </>}
      </ScrollView>
      <View style={styles.tabBar}>{tabs.map(item => <TouchableOpacity key={item} accessibilityRole="tab" accessibilityState={{ selected: tab === item }} style={styles.tab} onPress={() => setTab(item)}><Text style={[styles.tabLabel, tab === item && styles.tabActive]}>{item}</Text>{tab === item && <View style={styles.indicator}/>}</TouchableOpacity>)}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root:{ flex:1, backgroundColor:colors.bg }, header:{ paddingHorizontal:24, paddingTop:18, paddingBottom:18, flexDirection:'row', alignItems:'center', justifyContent:'space-between', borderBottomWidth:1, borderBottomColor:colors.border },
  brand:{ color:colors.text, fontWeight:'900', fontSize:30, letterSpacing:-2 }, brandDot:{ color:colors.accentLight, fontSize:12 }, tagline:{ color:colors.muted, fontSize:11, marginTop:2 },
  avatar:{ width:38,height:38,borderRadius:19,backgroundColor:colors.surface2,alignItems:'center',justifyContent:'center',borderColor:colors.accent,borderWidth:1 },avatarText:{ color:colors.accentLight,fontWeight:'700' },
  scroll:{flex:1},content:{padding:24,paddingBottom:48},eyebrow:{color:colors.accentLight,fontSize:11,fontWeight:'800',letterSpacing:2,marginTop:20,marginBottom:14},
  hero:{color:colors.text,fontSize:36,lineHeight:43,fontWeight:'800',letterSpacing:-1},highlight:{color:colors.accentLight},description:{color:colors.muted,fontSize:14,lineHeight:23,marginTop:16,marginBottom:20},
  primaryButton:{backgroundColor:colors.accent,borderRadius:14,paddingVertical:16,paddingHorizontal:20,alignSelf:'flex-start',marginTop:8},primaryLabel:{color:colors.text,fontSize:14,fontWeight:'700'},
  sectionTitle:{color:colors.text,fontSize:22,fontWeight:'800',marginTop:32,marginBottom:18},card:{flexDirection:'row',alignItems:'center',backgroundColor:colors.surface,borderWidth:1,borderColor:colors.border,borderRadius:16,padding:17,marginBottom:12},
  cardIcon:{width:44,color:colors.accentLight,fontSize:29},cardCopy:{flex:1},cardTitle:{color:colors.text,fontSize:16,fontWeight:'700'},cardSubtitle:{color:colors.muted,fontSize:12,marginTop:5},
  input:{backgroundColor:colors.surface,borderColor:colors.border,borderWidth:1,borderRadius:12,padding:16,color:colors.text,fontSize:15},
  tabBar:{flexDirection:'row',borderTopWidth:1,borderColor:colors.border,backgroundColor:colors.surface,paddingVertical:14},tab:{flex:1,alignItems:'center',gap:7},tabLabel:{color:colors.muted,fontSize:13,fontWeight:'600'},tabActive:{color:colors.accentLight},indicator:{width:18,height:3,borderRadius:3,backgroundColor:colors.accentLight}
});
