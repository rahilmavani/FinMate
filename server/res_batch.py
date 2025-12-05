import os
from dotenv import load_dotenv
import pinecone
from groq import Groq
import json
import re


# -----------------------------
# Pinecone setup
# -----------------------------
PINECONE_API_KEY = r"Pinecone API Key"
INDEX_NAME = "wondere"
pc = pinecone.Pinecone(api_key=PINECONE_API_KEY)
index = pc.Index(INDEX_NAME)

# -----------------------------
# Groq setup
# -----------------------------
GROQ_API_KEY = r"Groq API key"
client = Groq(api_key=GROQ_API_KEY)

# -----------------------------
# Batch Pinecone query
# -----------------------------
def batch_query_pinecone(descriptions, top_k=5, namespace="documents"):
    """
    Get top-k matches for each description in batch.
    Returns a list of lists of matches.
    """
    # Generate embeddings in batch
    response = pc.inference.embed(
        model="llama-text-embed-v2",
        inputs=descriptions,
        parameters={"input_type": "query"}
    )
    
    embeddings = [r['values'] for r in response]

    all_matches = []
    for emb in embeddings:
        res = index.query(
            namespace=namespace,
            vector=emb,
            top_k=top_k,
            include_values=False,
            include_metadata=True
        )
        all_matches.append(res.get('matches', []))
    return all_matches

# -----------------------------
# Parse Markdown-wrapped JSON blocks
# -----------------------------
def parse_groq_json_blocks(llm_output: str):
    """
    Parses LLM output that contains multiple JSON blocks (possibly in markdown)
    and returns a clean list of dictionaries.
    """
    results = []

    # Find all JSON blocks (even if wrapped in ```json ... ``` or ``` ... ```)
    json_blocks = re.findall(r"```(?:json)?\s*(\{.*?\})\s*```", llm_output, flags=re.DOTALL)
    
    for block in json_blocks:
        try:
            obj = json.loads(block)
            results.append(obj)
        except json.JSONDecodeError:
            print("Warning: Skipping invalid JSON block")
    
    return results

# -----------------------------
# Batch Groq classification
# -----------------------------
def classify_batch_groq(descriptions, pinecone_matches_batch):
    """
    Classify multiple descriptions in a single Groq call.
    Returns a structured list of dictionaries.
    """
    system_prompt = (
        "You are an assistant that classifies bank transaction descriptions into categories. "
        "Use the retrieved nearest examples to guide your classification."
    )

    # Build a single prompt with numbered descriptions
    user_prompt_parts = []
    for i, (desc, matches) in enumerate(zip(descriptions, pinecone_matches_batch), 1):
        examples_text = "\n".join([
            f"{j+1}. Description: {m['metadata']['description']}\n   Category: {m['metadata']['category']}\n   similarity_score: {m['score']:.4f}"
            for j, m in enumerate(matches)
        ]) or "No examples found."

        user_prompt_parts.append(f"""
{i}) Description: "{desc}"

Nearest examples:
{examples_text}

Tasks:
1) Predict the best category.
2) Provide a confidence score (0-1).
3) Give a short justification referring to nearest examples.
Output format (JSON exactly):
{{"Description": "{desc}", "Category": "<category>", "Confidence": <confidence_score>, "Justification": "<text>"}}
""")

    user_prompt = "\n---\n".join(user_prompt_parts)

    try:
        response = client.chat.completions.create(
            model="meta-llama/llama-4-scout-17b-16e-instruct",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            temperature=0.3
        )

        llm_output = response.choices[0].message.content.strip()
        # Parse multiple JSON blocks
        results = parse_groq_json_blocks(llm_output)
        return results

    except Exception as e:
        print(f"[Groq API Error]: {e}")
        return []

# -----------------------------
# Example usage
# -----------------------------
if __name__ == "__main__":
    input_json = {
        "descriptions": ["cash/swiggy", "hotel", "burger"]
    }

    descriptions = input_json["descriptions"]

    # Step 1: Get top-k Pinecone matches in batch
    pinecone_matches_batch = batch_query_pinecone(descriptions, top_k=5)

    # Step 2: Classify all descriptions in a single Groq call
    output = classify_batch_groq(descriptions, pinecone_matches_batch)

    # Step 3: Inspect structured output
    print(json.dumps(output, indent=2))