
import { GoogleGenAI, Type } from "@google/genai";
import { ExtractionResult, TransactionType } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const extractReceiptData = async (base64Image: string): Promise<ExtractionResult> => {
  const response = await ai.models.generateContent({
    model: 'gemini-3-flash-preview',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: 'image/jpeg',
            data: base64Image,
          },
        },
        {
          text: "Analyze this Thai bank slip or receipt. Extract the amount, date (in ISO format YYYY-MM-DD), merchant name as 'description', and a brief summary of what was bought as 'memo'. Determine if it's an Income or Expense. Suggest a category (e.g., Food, Travel, Salary, Shopping) and identify the account source (e.g., KBank, Cash). Return as JSON.",
        },
      ],
    },
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          amount: { type: Type.NUMBER },
          date: { type: Type.STRING },
          description: { type: Type.STRING },
          memo: { type: Type.STRING },
          category: { type: Type.STRING },
          type: { type: Type.STRING, enum: ['INCOME', 'EXPENSE'] },
          account: { type: Type.STRING },
        },
        required: ["amount", "date", "description", "memo", "category", "type", "account"],
      },
    },
  });

  const text = response.text;
  if (!text) throw new Error("Could not extract data from slip.");
  return JSON.parse(text) as ExtractionResult;
};
