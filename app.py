# -*- coding: utf-8 -*-
from flask import Flask, render_template, request, jsonify
import pandas as pd
import numpy as np
import re
import os
import time
import threading
import joblib
import nltk
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.svm import SVC
from sklearn.model_selection import train_test_split, StratifiedKFold
from sklearn.metrics import ConfusionMatrixDisplay, classification_report
from sklearn.preprocessing import LabelEncoder
from imblearn.pipeline import Pipeline
from snowballstemmer import TurkishStemmer
import base64
from io import BytesIO
import matplotlib.pyplot as plt
from skopt import BayesSearchCV
from skopt.space import Real, Integer
import traceback
import logging

app = Flask(__name__)
app.config['UPLOAD_FOLDER'] = 'static/files'

stemmer = TurkishStemmer()
TR_STOP_WORDS = nltk.corpus.stopwords.words('turkish') + [
    'bir', 'kadar', 'daha', 'kendi', 'gibi', 'için', 'olan', 'şey',
    'değil', 'ise', 'var', 'çok', 'bu', 'şu', 'her', 'hiç', 'veya'
]
TR_STOP_WORDS = list(set(TR_STOP_WORDS))
KATEGORILER = ['Teknoloji', 'Bilim', 'Sağlık', 'Spor', 'Siyaset', 'Yazılım', 'Sanat']

class VeriIsleyici:
    @staticmethod
    def metin_temizle(text):
        text = str(text).lower()
        text = re.sub(r'[^a-zğüşıöç\s]', '', text, flags=re.UNICODE)
        text = re.sub(r'\s+', ' ', text).strip()
        words = [
            stemmer.stemWord(word)
            for word in text.split()
            if word not in TR_STOP_WORDS and len(word) > 2
        ]
        return ' '.join(words) if words else 'bos_metin'

    @staticmethod
    def veri_artir(df, kat=3):
        synonyms = {
            'akıllı': ['zeki', 'pratik', 'akıl'],
            'sistem': ['düzen', 'mekanizma', 'altyapı'],
            'teknoloji': ['teknolojik', 'inovasyon', 'dijital'],
            'gelişme': ['ilerleme', 'evrim', 'büyüme']
        }
        augmented = []
        orijinal_veriler = df[df['is_augmented'] == False]
        for idx, row in orijinal_veriler.iterrows():
            original_text = row['text']
            for _ in range(kat):
                words = original_text.split()
                if len(words) > 4 and np.random.rand() < 0.7:
                    replace_idx = np.random.randint(0, len(words))
                    if words[replace_idx] in synonyms:
                        words[replace_idx] = np.random.choice(synonyms[words[replace_idx]])
                new_text = ' '.join(words)
                augmented.append({
                    'text': new_text,
                    'category': row['category'],
                    'temiz_metin': VeriIsleyici.metin_temizle(new_text),
                    'is_augmented': True,
                    'is_original': False
                })
            df.at[idx, 'is_augmented'] = True
        return pd.concat([df, pd.DataFrame(augmented)], ignore_index=True)

class MakaleSiniflandirici:
    def __init__(self):
        self.pipeline = Pipeline([
            ('tfidf', TfidfVectorizer(
                ngram_range=(1,2),
                max_features=8000,
                stop_words=TR_STOP_WORDS,
                sublinear_tf=True
            )),
            ('clf', SVC(
                kernel='rbf',
                probability=True,
                class_weight='balanced',
                decision_function_shape='ovr',
                cache_size=1000
            ))
        ])
        self.param_space = {
            'clf__C': Real(0.1, 10, prior='log-uniform'),
            'clf__gamma': Real(1e-4, 1e-1, prior='log-uniform'),
            'tfidf__max_df': Real(0.8, 0.95),
            'tfidf__min_df': Integer(2, 5)
        }
        self.le = LabelEncoder()
        self.le.fit(KATEGORILER)
        self.best_model = None
        self.bayes_search = None

    def egit(self, X, y):
        y_encoded = self.le.transform(y)
        start_time = time.time()
        self.bayes_search = BayesSearchCV(
            estimator=self.pipeline,
            search_spaces=self.param_space,
            n_iter=10,
            cv=StratifiedKFold(3, shuffle=True),
            scoring='f1_weighted',
            n_jobs=6,
            verbose=3,
            random_state=42
        )
        try:
            self.bayes_search.fit(X, y_encoded)
            self.best_model = self.bayes_search.best_estimator_
            joblib.dump(self.best_model, 'optimize_model.pkl')
            return self.bayes_search.best_score_, time.time() - start_time
        except Exception as e:
            print(f"Eğitim hatası: {str(e)}")
            raise

    def tahmin_yap(self, metin):
        if self.best_model is None:
            try:
                self.best_model = joblib.load('optimize_model.pkl')
            except FileNotFoundError:
                raise Exception("Model dosyası bulunamadı, lütfen önce modeli eğitin.")
            except Exception as e:
                raise Exception(f"Model yüklenirken hata oluştu: {str(e)}")
        temiz_metin = VeriIsleyici.metin_temizle(metin)
        tahmin = self.best_model.predict([temiz_metin])
        olasiliklar = self.best_model.predict_proba([temiz_metin])[0]
        kategori = self.le.inverse_transform(tahmin)[0]
        guven = np.max(olasiliklar) * 100
        return kategori, guven, olasiliklar

def veri_seti_olustur():
    dosya_adi = 'makale_verileri.csv'
    if os.path.exists(dosya_adi):
        df = pd.read_csv(dosya_adi)
        for kolon in ['is_augmented', 'is_original']:
            if kolon not in df.columns:
                df[kolon] = False
    else:
        base_data = {
            'text': [
                "Akıllı saatler kalp ritmi takibi yapabiliyor",
                "Yapay zeka tıbbi teşhislerde devrim yaratıyor",
                "Kuantum bilgisayarlar şifreleme sistemlerini değiştirecek",
                "CRISPR gen düzenleme teknolojisi etik tartışmalara yol açıyor",
                "Düzenli egzersiz kalp sağlığını korumada kritik rol oynuyor",
                "Siyasi partiler seçim reformu için anlaşmaya vardı",
                "Python programlama dili yapay zeka geliştirmede lider konumda",
                "Soyut ekspresyonizm modern sanatta yeni trendleri belirliyor"
            ],
            'category': ['Teknoloji', 'Bilim', 'Teknoloji', 'Sağlık', 'Sağlık', 'Siyaset', 'Yazılım', 'Sanat']
        }
        df = pd.DataFrame(base_data)
        df['is_original'] = True
        df['is_augmented'] = False
        df['temiz_metin'] = df['text'].apply(VeriIsleyici.metin_temizle)
    df = VeriIsleyici.veri_artir(df)
    df.to_csv(dosya_adi, index=False)
    return df.dropna().sample(frac=1, random_state=42).reset_index(drop=True)

model = MakaleSiniflandirici()
df = veri_seti_olustur()

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in {'txt', 'csv'}

@app.route('/')
def index():
    return render_template('index.html', categories=KATEGORILER)

@app.route('/train', methods=['POST'])
def train_model():
    def training_task():
        try:
            global model, df, KATEGORILER
            logger = logging.getLogger('training_logger')
            logger.setLevel(logging.INFO)
            if logger.hasHandlers():
                logger.handlers.clear()
            handler = logging.FileHandler('training.log', mode='w', encoding='utf-8')
            handler.setFormatter(logging.Formatter('%(asctime)s - %(message)s'))
            logger.addHandler(handler)

            joblib.dump({'progress': 20, 'status': 'in_progress'}, 'training_progress.pkl')
            class_counts = df['category'].value_counts()
            if any(count < 2 for count in class_counts):
                raise ValueError("Bazı sınıfların yetersiz örneği var. Her sınıf için en az 2 örnek gereklidir.")

            X = df['temiz_metin']
            y = df['category']
            X_train, X_test, y_train, y_test = train_test_split(
                X, y, test_size=0.2, stratify=y, random_state=42
            )

            joblib.dump({'progress': 40, 'status': 'in_progress'}, 'training_progress.pkl')
            # DÜZELTME: Modeli sadece eğitim setiyle eğit
            score, train_time = model.egit(X_train, y_train)
            joblib.dump({'progress': 80, 'status': 'in_progress'}, 'training_progress.pkl')

            plt.switch_backend('Agg')
            y_test_encoded = model.le.transform(y_test)
            y_pred = model.bayes_search.predict(X_test)

            report = classification_report(
                y_test_encoded,
                y_pred,
                target_names=model.le.classes_,
                output_dict=True
            )

            fig, ax = plt.subplots(figsize=(10, 8))
            ConfusionMatrixDisplay.from_predictions(
                y_test_encoded, y_pred,
                display_labels=model.le.classes_,
                labels=np.arange(len(KATEGORILER)),
                cmap='Blues',
                xticks_rotation=45,
                ax=ax
            )
            buf = BytesIO()
            plt.savefig(buf, format='png')
            plt.close()
            confusion_img = base64.b64encode(buf.getbuffer()).decode("ascii")

            training_results = {
                'score': score,
                'time': train_time,
                'confusion_matrix': confusion_img,
                'best_params': model.bayes_search.best_params_,
                'test_report': report,
                'dataset_size': len(df)
            }
            joblib.dump(training_results, 'training_results.pkl')
            joblib.dump({'progress': 100, 'status': 'completed'}, 'training_progress.pkl')

        except Exception as e:
            error_msg = f"❌ Kritik Hata: {str(e)}\n{traceback.format_exc()}"
            print(error_msg)
            logger = logging.getLogger('training_logger')
            logger.error(error_msg)
            joblib.dump({'error': error_msg, 'status': 'error'}, 'training_progress.pkl')

    thread = threading.Thread(target=training_task)
    thread.start()
    return jsonify({'status': 'training_started'})

@app.route('/training_status')
def training_status():
    if os.path.exists('training_progress.pkl'):
        try:
            progress_data = joblib.load('training_progress.pkl')
            if progress_data['status'] == 'completed':
                results = joblib.load('training_results.pkl')
                os.remove('training_progress.pkl')
                os.remove('training_results.pkl')
                return jsonify({'status': 'completed', 'results': results})
            elif progress_data['status'] == 'error':
                os.remove('training_progress.pkl')
                return jsonify({'status': 'error', 'message': progress_data['error']})
            else:
                return jsonify({'status': 'in_progress', 'progress': progress_data['progress']})
        except Exception as e:
            return jsonify({'status': 'error', 'message': f"Dosya okuma hatası: {str(e)}"})
    return jsonify({'status': 'in_progress', 'progress': 0})

@app.route('/predict', methods=['POST'])
def predict():
    try:
        if 'file' in request.files:
            file = request.files['file']
            if file.filename == '':
                return jsonify({"error": "Dosya seçilmedi!"}), 400
            if file and allowed_file(file.filename):
                lines = []
                try:
                    if file.filename.endswith('.csv'):
                        df_file = pd.read_csv(file)
                        lines = df_file.iloc[:,0].astype(str).tolist()
                    else:
                        content = file.read().decode('utf-8')
                        lines = [line.strip() for line in content.split('\n') if line.strip()]
                except Exception as e:
                    return jsonify({"error": f"Dosya okuma hatası: {str(e)}"}), 400
                results = []
                for text in lines:
                    if 3 < len(text) < 10000:
                        category, confidence, proba = model.tahmin_yap(text)
                        results.append({
                            'text': text,
                            'category': category,
                            'confidence': confidence,
                            'probabilities': {cat: f"{prob*100:.1f}%" for cat, prob in zip(model.le.classes_, proba)}
                        })
                return jsonify({'predictions': results})
            else:
                return jsonify({"error": "Geçersiz dosya formatı! Sadece .txt ve .csv desteklenir."}), 400
        else:
            data = request.get_json()
            text = data['text']
            if len(text.strip()) < 50:
                return jsonify({"error": "Metin en az 50 karakter olmalı!"}), 400
            category, confidence, proba = model.tahmin_yap(text)
            return jsonify({
                'category': category,
                'confidence': confidence,
                'probabilities': {cat: f"{prob*100:.1f}%" for cat, prob in zip(model.le.classes_, proba)}
            })
    except Exception as e:
        return jsonify({"error": f"Tahmin hatası: {str(e)}"}), 500

@app.route('/add_data', methods=['POST'])
def add_data():
    text = request.form.get('text', '').strip()
    category = request.form.get('category', '').strip()
    if not text or not category:
        return jsonify({'status': 'error', 'message': 'Metin ve kategori zorunludur!'}), 400
    if len(text) < 50:
        return jsonify({'status': 'error', 'message': 'Metin en az 50 karakter olmalı!'}), 400
    if category not in KATEGORILER:
        return jsonify({'status': 'error', 'message': 'Geçersiz kategori!'}), 400

    new_data = pd.DataFrame([{
        'text': text,
        'category': category,
        'temiz_metin': VeriIsleyici.metin_temizle(text),
        'is_original': True,
        'is_augmented': False
    }])
    dosya_adi = 'makale_verileri.csv'
    file_exists = os.path.exists(dosya_adi)
    new_data.to_csv(dosya_adi, mode='a', header=not file_exists, index=False)
    global df
    df = veri_seti_olustur()
    return jsonify({
        'status': 'success',
        'new_count': len(df),
        'new_data': new_data.iloc[0].to_dict()
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)