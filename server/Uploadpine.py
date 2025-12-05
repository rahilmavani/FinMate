
import pandas as pd
from pinecone import Pinecone, ServerlessSpec
import re
from tqdm import tqdm
import time

# === CONFIG ===
PINECONE_API_KEY = "pcsk_5U1wrJ_L8yvDHKX9FBPD7mtEapnbmBAPCcpbXtiCpghjiwAJXGLE4vBWCp6nhH6NRXadCc"
INDEX_HOST = "https://wondere-44rdla1.svc.aped-4627-b74a.pinecone.io"
INDEX_NAME = "wondere"
CSV_PATH = r'C:\Users\hansr\Documents\Termwork\HACK\distinct_description_category_pairs.csv'
MAX_CHARS = 7000  # Safe limit for ~2048 tokens
BATCH_SIZE = 48   # Safe batch size
NAMESPACE = "description_category"

# === INIT ===
pc = Pinecone(api_key=PINECONE_API_KEY)

# Ensure index exists
if INDEX_NAME not in [idx.name for idx in pc.list_indexes()]:
    pc.create_index(
        name=INDEX_NAME,
        dimension=1024,
        metric="cosine",
        spec=ServerlessSpec(cloud="aws", region="us-east-1")
    )

index = pc.Index(INDEX_NAME)

# === CLEANING FUNCTION ===
def clean_message(msg, max_chars=MAX_CHARS):
    if not isinstance(msg, str):
        return None
    msg = msg.strip()
    if not msg or len(msg) > max_chars:
        return None
    msg = re.sub(r"[!?.,]{3,}", ".", msg)
    msg = re.sub(r"(.)\1{3,}", r"\1", msg)
    return msg

# === LOAD & CLEAN DATA ===
df = pd.read_csv(CSV_PATH)

# Process both Description and Category columns
clean_data = []
for idx, row in df.iterrows():
    description = clean_message(row.get('Description'))
    category = row.get('Category')
    
    if description and pd.notna(category):
        clean_data.append({
            'description': description,
            'category': str(category).strip()
        })

print(f"✅ {len(clean_data)} clean entries ready for embedding.")

# === EMBED & UPSERT ===
batch_size = 48

for i in tqdm(range(0, len(clean_data), batch_size)):
    batch = clean_data[i:i + batch_size]
    batch_texts = [item['description'] for item in batch]

    try:
        response = pc.inference.embed(
            model="llama-text-embed-v2",
            inputs=batch_texts,
            parameters={"input_type": "passage"}
        )
        embeddings = response.get('data', response)
    except Exception as e:
        print(f"❌ Embedding failed at batch {i}: {e}")
        continue

    to_upsert = []
    for j, item in enumerate(embeddings):
        vector_values = item.get('values') or item.get('embedding')
        if vector_values:
            to_upsert.append({
                "id": f"doc-{i + j}",
                "values": vector_values,
                "metadata": {
                    "description": batch[j]['description'],
                    "category": batch[j]['category']
                }
            })

    try:
        index.upsert(vectors=to_upsert, namespace="documents")
    except Exception as err:
        print(f"❌ Upsert failed at batch starting {i}: {err}")

    time.sleep(0.5)

print("✅ All data embedded and uploaded.")