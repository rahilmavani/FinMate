import os
from dotenv import load_dotenv
import pinecone
from groq import Groq

# -----------------------------
# Pinecone setup
# -----------------------------
PINECONE_API_KEY = r"Pinecone API key"
INDEX_NAME = "wondere"
pc = pinecone.Pinecone(api_key=PINECONE_API_KEY)
index = pc.Index(INDEX_NAME)

# -----------------------------
# Groq setup
# -----------------------------
GROQ_API_KEY = r"GROQ API Key"
client = Groq(api_key=GROQ_API_KEY)

# -----------------------------
# Query Pinecone for top-k matches
# -----------------------------
def query_pinecone(input_text, top_k=5, namespace="documents"):
    # Generate embedding
    query_response = pc.inference.embed(
        model="llama-text-embed-v2",
        inputs=[input_text],
        parameters={"input_type": "query"}
    )

    # Correct access - response is directly iterable
    query_embedding = query_response[0]['values']

    # Query the index
    res = index.query(
        namespace=namespace,
        vector=query_embedding,
        top_k=top_k,
        include_values=False,
        include_metadata=True
    )

    return res['matches'] if 'matches' in res else []

# -----------------------------
# Groq classification
# -----------------------------
def classify_transaction_groq(query_text, pinecone_matches):
    # Build few-shot nearest examples
    examples_text = "\n\n".join([
        f"{i+1}. Description: {m['metadata']['description']}\n   Category: {m['metadata']['category']}\n   similarity_score: {m['score']:.4f}"
        for i, m in enumerate(pinecone_matches)
    ]) or "No examples found."

    # Prompt
    system_prompt = (
        "You are an assistant that classifies bank transaction descriptions into categories. "
        "Use the retrieved nearest examples to guide your classification."
    )

    user_prompt = f"""
User description to classify:
\"\"\"{query_text}\"\"\"

Nearest examples (few-shot):
{examples_text}

Tasks:
1) Predict the best category for the user description.
2) Provide a confidence score between 0 and 1.
3) Give a short justification referring to the nearest examples and their similarity scores.

Output format (exactly):
Category: <category>
Confidence: <confidence_score between 0-1>
Justification: <text>
"""

    try:
        response = client.chat.completions.create(
            model="meta-llama/llama-4-scout-17b-16e-instruct",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            temperature=0.3
        )
        return response.choices[0].message.content.strip()
    except Exception as e:
        print(f"[Groq API Error]: {e}")
        return "Error: Could not generate classification."

# -----------------------------
# Example usage
# -----------------------------
query_text = "upi/zomato"

# Step 1: Retrieve nearest matches from Pinecone
matches = query_pinecone(query_text, top_k=5, namespace="documents")

# Step 2: Classcify using Groq LLM
output = classify_transaction_groq(query_text, matches)
# print(output)