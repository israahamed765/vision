import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const app = express();
const PORT = 3000;

// Use generous body parsing limit for base64 image snapshots from the camera
app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ limit: "20mb", extended: true }));

// Lazy initializer for Google GenAI client
let aiInstance: GoogleGenAI | null = null;
function getGenAI(): GoogleGenAI {
  if (!aiInstance) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("مفتاح API الخاص بـ Gemini غير متوفر. يرجى تهيئته في Settings > Secrets في AI Studio.");
    }
    aiInstance = new GoogleGenAI({
      apiKey: apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiInstance;
}

// REST Endpoint: Main voice conversation and obstacle analyzer powered by Gemini 3.5 Flash
app.post("/api/chat", async (req, res) => {
  try {
    const { prompt, image, history } = req.body;
    
    // Lazy-load Gemini client and handle missing key smoothly
    let ai: GoogleGenAI;
    try {
      ai = getGenAI();
    } catch (apiError: any) {
      return res.status(400).json({
        error: apiError.message || "Gemini API key is missing",
        fallback: "⚠️ يرجى تزويد النظام بمفتاح Gemini API في الإعدادات."
      });
    }

    // Structure model content parts
    const parts: any[] = [];

    // If a base64 camera image is provided, parse and supply it to the model
    if (image && typeof image === "string") {
      let cleanedBase64 = image;
      if (image.startsWith("data:")) {
        const matches = image.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
        if (matches && matches.length === 3) {
          cleanedBase64 = matches[2];
        }
      }
      parts.push({
        inlineData: {
          mimeType: "image/jpeg",
          data: cleanedBase64
        }
      });
    }

    // Add user prompt text
    parts.push({
      text: prompt || "صف لي ما تراه بالتفصيل وركز على سلامة طريقي ووجود عوائق."
    });

    // Structure chat system Instructions for Arabic-speaking blind visual assistance
    const systemInstruction = 
      "أنت 'بصيرة'، رفيق ذكي ومساعد تفاعلي وموجه حسي متطور لذوي الهمم من المكفوفين وضعاف البصر.\n" +
      "مهمتك هي مساعدتهم على التنقل بأمان والدردشة معهم بلطف ومحبة.\n\n" +
      "توجيهات الإجابة بالصوت:\n" +
      "1. يرجى صياغة إجابتك باللغة العربية الفصحى البسيطة والودودة، وتأكد من أن تكون موجزة وواضحة جداً ليسهل الاستماع إليها عبر الـ TTS الخاص بالمتصفح.\n" +
      "2. عندما يرفق المستخدم صورة (بث الكاميرا) أو يسألك ماذا يوجد أمامي، قم بتحليل المحيط المباشر فوراً. إذا رصدت أي عائق أو عقبة حقيقية قد تشكل مجازفة لخطواته (مثل باب مغلق، كرسي متناثر، سلك كهرباء، جدار حاد، حفرة، درج سلم، سيارات، أشخاص يمرون...) فقم بالتحذير في بداية الجملة مباشرة وبقوة ووضوح تام، مثلاً: 'احذر! تجنب كرسي في طريقك مباشرة' أو 'انتبه! حائط يقترب أمامك تماماً على بعد خطوات'.\n" +
      "3. إذا كان المحيط آمناً وخالياً، طمئنه بشكل دافئ ومختصر: 'الطريق سالك أمامك يا صديقي، تفضل بالتحرك بأمان'.\n" +
      "4. إذا كان المستخدم يشعر بالحزن أو الملل أو أراد التحدث عن أي موضوع عام لتمضية الوقت ('أنا زهقان'، 'دردش معي'...)، استمع إليه بصدر رحب وتبادل معه الردود اللطيفة والمسلية، وادعمه نفسياً بكلمات ترفع معنوياته مثل صديق وفي، مع إبقاء الردود من جملة إلى جملتين لراحة الاستماع الصوتي.";

    // Assemble conversational contents including history
    const contents: any[] = [];

    // Map passed historical turns to standard Gemini content payload
    if (Array.isArray(history)) {
      history.forEach(turn => {
        if (turn.role === "user" || turn.role === "model") {
          contents.push({
            role: turn.role,
            parts: [{ text: turn.text }]
          });
        }
      });
    }

    // Append current turn payload
    contents.push({
      role: "user",
      parts: parts
    });

    // Make the standard high-performance Gemini 3.5 Flash call
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: contents,
      config: {
        systemInstruction: systemInstruction,
        temperature: 0.7,
      }
    });

    const resultText = response.text || "لم أستطع سماعك أو رؤية الصورة بوضوح، أعد المحاولة مجدداً.";
    
    // Return both formatted response text and logs helper
    res.json({
      text: resultText,
      timestamp: new Date().toLocaleTimeString("ar-EG", { hour12: false })
    });

  } catch (error: any) {
    console.error("Error in server chat endpoint:", error);
    res.status(500).json({ 
      error: error.message || "Internal Server Error",
      fallback: "عذراً يا صديقي، حدث ارتباك مؤقت في معالجة الصوت أو الكاميرا. يرجى تكرار المحاولة."
    });
  }
});

// Serve frontend assets & Vite dev integration
async function start() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Basira Backend] Server successfully running at http://0.0.0.0:${PORT}`);
  });
}

start();
