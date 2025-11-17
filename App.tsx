
import React, { useState, useCallback } from 'react';
import { GoogleGenAI } from "@google/genai";
import { MicIcon, StopIcon, LoaderIcon, CheckCircleIcon, XCircleIcon, InfoIcon } from './components/Icons';

type Status = 'IDLE' | 'RECORDING' | 'PROCESSING' | 'SUCCESS' | 'ERROR';

const StatusDisplay: React.FC<{ status: Status; error?: string }> = ({ status, error }) => {
  const statusConfig = {
    IDLE: {
      text: "Ready to transcribe",
      icon: <InfoIcon className="w-6 h-6 text-blue-400" />,
      bgColor: "bg-blue-900/20",
      textColor: "text-blue-300",
    },
    RECORDING: {
      text: "Recording... Speak into your microphone.",
      icon: <div className="w-5 h-5 bg-red-500 rounded-full animate-pulse"></div>,
      bgColor: "bg-red-900/20",
      textColor: "text-red-300",
    },
    PROCESSING: {
      text: "Processing audio... Please wait.",
      icon: <LoaderIcon className="w-6 h-6 text-yellow-400 animate-spin" />,
      bgColor: "bg-yellow-900/20",
      textColor: "text-yellow-300",
    },
    SUCCESS: {
      text: "Transcription successful!",
      icon: <CheckCircleIcon className="w-6 h-6 text-green-400" />,
      bgColor: "bg-green-900/20",
      textColor: "text-green-300",
    },
    ERROR: {
      text: error || "An unknown error occurred.",
      icon: <XCircleIcon className="w-6 h-6 text-red-400" />,
      bgColor: "bg-red-900/20",
      textColor: "text-red-400",
    },
  };

  const currentStatus = statusConfig[status];

  return (
    <div className={`flex items-center p-4 rounded-lg border border-gray-700 ${currentStatus.bgColor}`}>
      <div className="flex-shrink-0">{currentStatus.icon}</div>
      <div className="ml-3">
        <p className={`text-sm font-medium ${currentStatus.textColor}`}>
          {currentStatus.text}
        </p>
      </div>
    </div>
  );
};


export default function App() {
  const [status, setStatus] = useState<Status>('IDLE');
  const [transcription, setTranscription] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
  const [audioChunks, setAudioChunks] = useState<Blob[]>([]);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      setMediaRecorder(recorder);
      recorder.start();
      setStatus('RECORDING');
      setTranscription('');
      setError('');

      recorder.ondataavailable = (event) => {
        setAudioChunks((prev) => [...prev, event.data]);
      };
      
      recorder.onstop = () => {
        stream.getTracks().forEach(track => track.stop());
      };

    } catch (err) {
      if (err instanceof Error) {
        setError(err.message || 'Could not access microphone.');
      } else {
        setError('An unknown error occurred while accessing the microphone.');
      }
      setStatus('ERROR');
    }
  };

  const stopRecording = useCallback(() => {
    if (mediaRecorder) {
      mediaRecorder.stop();
      setStatus('PROCESSING');
      
      // Use a new Promise to handle the blob creation from chunks
      const recorderPromise = new Promise<Blob>((resolve) => {
        mediaRecorder.addEventListener('stop', () => {
          const audioBlob = new Blob(audioChunks, { type: 'audio/webm' });
          resolve(audioBlob);
          setAudioChunks([]); // Clear chunks for next recording
        });
      });
      
      recorderPromise.then(handleTranscription);
    }
  }, [mediaRecorder, audioChunks]);


  const fileToGenerativePart = (file: Blob) => {
    return new Promise<{ inlineData: { data: string; mimeType: string } }>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result !== 'string') {
          return reject(new Error("File could not be read as a string."));
        }
        const base64Data = reader.result.split(',')[1];
        resolve({
          inlineData: {
            data: base64Data,
            mimeType: file.type,
          },
        });
      };
      reader.onerror = (err) => reject(err);
      reader.readAsDataURL(file);
    });
  };

  const handleTranscription = async (audioBlob: Blob) => {
    if (!process.env.API_KEY) {
        setError("API key is not set. Please configure it in your environment.");
        setStatus('ERROR');
        return;
    }
      
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

      const audioPart = await fileToGenerativePart(audioBlob);
      const prompt = "You are an AI transcription assistant. Please accurately transcribe the following audio file into clear and readable English text. Include punctuation and line breaks where appropriate. Do not summarize, just provide the full transcription exactly as spoken.";
      
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ parts: [
          { text: prompt },
          audioPart
        ]}]
      });

      const text = response.text;
      setTranscription(text);
      setStatus('SUCCESS');
    } catch (err) {
      if (err instanceof Error) {
        setError(err.message || "An error occurred during transcription.");
      } else {
        setError("An unknown error occurred during transcription.");
      }
      setStatus('ERROR');
    }
  };
  
  const handleButtonClick = () => {
    if (status === 'RECORDING') {
      stopRecording();
    } else {
      startRecording();
    }
  };

  return (
    <div className="min-h-screen bg-gray-900 text-gray-200 flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8">
      <div className="w-full max-w-2xl mx-auto space-y-8">
        <header className="text-center">
          <h1 className="text-4xl sm:text-5xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-600">
            Audio Transcriber
          </h1>
          <p className="mt-2 text-lg text-gray-400">
            Record your voice and get an instant transcription with Gemini.
          </p>
        </header>

        <main className="bg-gray-800/50 backdrop-blur-sm border border-gray-700 rounded-2xl shadow-2xl p-6 sm:p-8 space-y-6">
          <StatusDisplay status={status} error={error} />

          <div className="flex justify-center">
            <button
              onClick={handleButtonClick}
              disabled={status === 'PROCESSING'}
              className={`
                flex items-center justify-center w-24 h-24 rounded-full transition-all duration-300 ease-in-out focus:outline-none focus:ring-4
                ${status === 'RECORDING' ? 'bg-red-600 hover:bg-red-700 focus:ring-red-500/50 animate-pulse' : 'bg-purple-600 hover:bg-purple-700 focus:ring-purple-500/50'}
                ${status === 'PROCESSING' ? 'bg-gray-600 cursor-not-allowed' : ''}
              `}
              aria-label={status === 'RECORDING' ? 'Stop recording' : 'Start recording'}
            >
              {status === 'RECORDING' ? (
                <StopIcon className="w-10 h-10 text-white" />
              ) : (
                <MicIcon className="w-10 h-10 text-white" />
              )}
            </button>
          </div>
          
          <div className="w-full h-px bg-gray-700"></div>

          <div className="min-h-[150px] bg-gray-900/70 p-4 rounded-lg border border-gray-700 focus:outline-none focus:ring-2 focus:ring-purple-500">
            {transcription ? (
              <p className="text-gray-300 whitespace-pre-wrap">{transcription}</p>
            ) : (
              <p className="text-gray-500">Your transcription will appear here...</p>
            )}
          </div>
        </main>

        <footer className="text-center text-gray-500 text-sm">
          <p>Powered by Google Gemini</p>
        </footer>
      </div>
    </div>
  );
}
