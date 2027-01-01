package org.prayerwork.mobile;

import android.media.AudioAttributes;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(name = "NativeTextToSpeech")
public class TextToSpeechPlugin extends Plugin {
    private final Object lock = new Object();
    private TextToSpeech tts;
    private boolean initializing = false;
    private boolean ready = false;
    private final List<InitCallback> pendingInit = new ArrayList<>();
    private final Map<String, PluginCall> pendingCalls = new HashMap<>();

    private interface InitCallback {
        void onReady(TextToSpeech engine);
        void onError(String message);
    }

    @Override
    public void load() {
        ensureInitialized(new InitCallback() {
            @Override
            public void onReady(TextToSpeech engine) {
                // Warmed up so voices and playback are ready when requested.
            }

            @Override
            public void onError(String message) {
                // Reported on explicit getVoices/speak calls.
            }
        });
    }

    private void ensureInitialized(InitCallback callback) {
        synchronized (lock) {
            if (ready && tts != null) {
                callback.onReady(tts);
                return;
            }
            pendingInit.add(callback);
            if (initializing) {
                return;
            }
            initializing = true;
        }

        getBridge().getActivity().runOnUiThread(() -> {
            try {
                final TextToSpeech[] holder = new TextToSpeech[1];
                holder[0] = new TextToSpeech(getContext().getApplicationContext(), status -> {
                    List<InitCallback> callbacks;
                    TextToSpeech engine;
                    synchronized (lock) {
                        initializing = false;
                        callbacks = new ArrayList<>(pendingInit);
                        pendingInit.clear();
                        if (status == TextToSpeech.SUCCESS && holder[0] != null) {
                            tts = holder[0];
                            ready = true;
                            configureEngine(tts);
                            engine = tts;
                        } else {
                            ready = false;
                            engine = null;
                            if (holder[0] != null) {
                                try {
                                    holder[0].shutdown();
                                } catch (Exception ignored) {
                                }
                            }
                        }
                    }

                    if (engine != null) {
                        for (InitCallback cb : callbacks) {
                            cb.onReady(engine);
                        }
                    } else {
                        for (InitCallback cb : callbacks) {
                            cb.onError("Initialisation du moteur TTS Android impossible (statut " + status + ").");
                        }
                    }
                });
            } catch (Exception e) {
                List<InitCallback> callbacks;
                synchronized (lock) {
                    initializing = false;
                    ready = false;
                    callbacks = new ArrayList<>(pendingInit);
                    pendingInit.clear();
                }
                String message = e.getMessage() != null ? e.getMessage() : "Erreur lors de l'initialisation TTS.";
                for (InitCallback cb : callbacks) {
                    cb.onError(message);
                }
            }
        });
    }

    private void configureEngine(TextToSpeech engine) {
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();
        engine.setAudioAttributes(attributes);

        engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override
            public void onStart(String utteranceId) {
                // Playback started.
            }

            @Override
            public void onDone(String utteranceId) {
                resolveUtterance(utteranceId);
            }

            @Override
            public void onStop(String utteranceId, boolean interrupted) {
                resolveUtterance(utteranceId);
            }

            @Override
            @Deprecated
            public void onError(String utteranceId) {
                rejectUtterance(utteranceId, "La synthèse vocale Android a échoué.");
            }

            @Override
            public void onError(String utteranceId, int errorCode) {
                rejectUtterance(utteranceId, "La synthèse vocale Android a échoué (code " + errorCode + ").");
            }
        });
    }

    private void resolveUtterance(String utteranceId) {
        PluginCall call;
        synchronized (lock) {
            call = pendingCalls.remove(utteranceId);
        }
        if (call != null) {
            call.resolve(new JSObject());
        }
    }

    private void rejectUtterance(String utteranceId, String message) {
        PluginCall call;
        synchronized (lock) {
            call = pendingCalls.remove(utteranceId);
        }
        if (call != null) {
            call.reject(message);
        }
    }

    private void resolveAllPendingCalls() {
        List<PluginCall> calls;
        synchronized (lock) {
            calls = new ArrayList<>(pendingCalls.values());
            pendingCalls.clear();
        }
        for (PluginCall call : calls) {
            call.resolve(new JSObject());
        }
    }

    @PluginMethod
    public void getVoices(PluginCall call) {
        ensureInitialized(new InitCallback() {
            @Override
            public void onReady(TextToSpeech engine) {
                try {
                    Set<Voice> rawVoices = engine.getVoices();
                    List<Voice> list = new ArrayList<>();
                    if (rawVoices != null) {
                        for (Voice voice : rawVoices) {
                            if (voice != null && voice.getName() != null && voice.getLocale() != null) {
                                list.add(voice);
                            }
                        }
                    }
                    list.sort(Comparator
                        .comparing((Voice v) -> v.getLocale().toLanguageTag(), String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(Voice::getName, String.CASE_INSENSITIVE_ORDER));

                    JSArray voices = new JSArray();
                    for (Voice voice : list) {
                        JSObject item = new JSObject();
                        item.put("voiceURI", voice.getName());
                        item.put("name", voice.getName());
                        item.put("lang", voice.getLocale().toLanguageTag());
                        voices.put(item);
                    }
                    JSObject result = new JSObject();
                    result.put("voices", voices);
                    call.resolve(result);
                } catch (Exception e) {
                    call.reject(e.getMessage() != null ? e.getMessage() : "Impossible de lister les voix TTS.");
                }
            }

            @Override
            public void onError(String message) {
                call.reject(message);
            }
        });
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.resolve(new JSObject());
            return;
        }
        String langTag = call.getString("lang", "fr-FR");
        String voiceURI = call.getString("voiceURI", "");
        float rate = clamp(call.getFloat("rate", 1.0f), 0.1f, 4.0f);
        float pitch = clamp(call.getFloat("pitch", 1.0f), 0.1f, 2.0f);
        float volume = clamp(call.getFloat("volume", 1.0f), 0.0f, 1.0f);

        ensureInitialized(new InitCallback() {
            @Override
            public void onReady(TextToSpeech engine) {
                try {
                    Voice selectedVoice = selectVoice(engine, voiceURI, langTag);
                    if (selectedVoice != null) {
                        engine.setVoice(selectedVoice);
                    } else {
                        Locale locale = Locale.forLanguageTag(langTag != null && !langTag.isEmpty() ? langTag : "fr-FR");
                        int langResult = engine.setLanguage(locale);
                        if (langResult == TextToSpeech.LANG_MISSING_DATA || langResult == TextToSpeech.LANG_NOT_SUPPORTED) {
                            String languageOnly = locale.getLanguage();
                            if (languageOnly != null && !languageOnly.isEmpty()) {
                                int fallbackResult = engine.setLanguage(Locale.forLanguageTag(languageOnly));
                                if (fallbackResult == TextToSpeech.LANG_MISSING_DATA || fallbackResult == TextToSpeech.LANG_NOT_SUPPORTED) {
                                    call.reject("Langue TTS non installée : " + langTag);
                                    return;
                                }
                            } else {
                                call.reject("Langue TTS non installée : " + langTag);
                                return;
                            }
                        }
                    }

                    engine.setSpeechRate(rate);
                    engine.setPitch(pitch);

                    Bundle params = new Bundle();
                    params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume);

                    // Flush previous queued utterances cleanly.
                    resolveAllPendingCalls();
                    String utteranceId = UUID.randomUUID().toString();
                    synchronized (lock) {
                        pendingCalls.put(utteranceId, call);
                    }

                    int status = engine.speak(text, TextToSpeech.QUEUE_FLUSH, params, utteranceId);
                    if (status == TextToSpeech.ERROR) {
                        rejectUtterance(utteranceId, "Impossible de lancer la synthèse vocale Android.");
                    }
                } catch (Exception e) {
                    call.reject(e.getMessage() != null ? e.getMessage() : "Erreur lors de la synthèse vocale Android.");
                }
            }

            @Override
            public void onError(String message) {
                call.reject(message);
            }
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        TextToSpeech engine;
        synchronized (lock) {
            engine = ready ? tts : null;
        }
        if (engine != null) {
            try {
                engine.stop();
            } catch (Exception ignored) {
            }
        }
        resolveAllPendingCalls();
        call.resolve(new JSObject());
    }

    private Voice selectVoice(TextToSpeech engine, String voiceURI, String langTag) {
        Set<Voice> voices = engine.getVoices();
        if (voices == null || voices.isEmpty()) {
            return null;
        }
        if (voiceURI != null && !voiceURI.isEmpty()) {
            for (Voice voice : voices) {
                if (voice != null && voiceURI.equals(voice.getName())) {
                    return voice;
                }
            }
        }
        String normalizedTag = langTag == null ? "fr-fr" : langTag.toLowerCase(Locale.ROOT);
        int dash = normalizedTag.indexOf('-');
        String languagePrefix = dash > 0 ? normalizedTag.substring(0, dash) : normalizedTag;

        Voice exactOnline = null;
        Voice prefixLocal = null;
        Voice prefixOnline = null;

        for (Voice voice : voices) {
            if (voice == null || voice.getLocale() == null) continue;
            String tag = voice.getLocale().toLanguageTag().toLowerCase(Locale.ROOT);
            boolean local = !voice.isNetworkConnectionRequired();
            if (tag.equals(normalizedTag)) {
                if (local) return voice;
                if (exactOnline == null) exactOnline = voice;
            } else if (tag.equals(languagePrefix) || tag.startsWith(languagePrefix + "-")) {
                if (local && prefixLocal == null) prefixLocal = voice;
                else if (prefixOnline == null) prefixOnline = voice;
            }
        }
        if (exactOnline != null) return exactOnline;
        if (prefixLocal != null) return prefixLocal;
        return prefixOnline;
    }

    private static float clamp(float value, float min, float max) {
        return Math.max(min, Math.min(max, value));
    }

    @Override
    protected void handleOnDestroy() {
        TextToSpeech engine;
        synchronized (lock) {
            engine = tts;
            tts = null;
            ready = false;
            initializing = false;
            pendingInit.clear();
        }
        resolveAllPendingCalls();
        if (engine != null) {
            try {
                engine.stop();
                engine.shutdown();
            } catch (Exception ignored) {
            }
        }
        super.handleOnDestroy();
    }
}
