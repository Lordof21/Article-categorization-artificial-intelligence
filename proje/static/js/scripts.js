function showSection(sectionId) {
    $('.content-section').hide();
    $(`#${sectionId}Section`).show();
    $('.nav-link').removeClass('active');
    $(`a[onclick*="${sectionId}"]`).addClass('active');
}

// Pasta grafiği çizme fonksiyonu
function drawPieChart(probabilities) {
    console.log("Drawing pie chart with probabilities:", probabilities);
    let canvas = document.getElementById('pieChart');
    if (!canvas) {
        console.warn("Canvas bulunamadı, oluşturuluyor...");
        const container = document.getElementById('resultContainer');
        canvas = document.createElement('canvas');
        canvas.id = 'pieChart';
        canvas.style.maxWidth = '400px';
        canvas.style.maxHeight = '400px';
        canvas.style.margin = 'auto';
        container.appendChild(canvas);
    }
    const ctx = canvas.getContext('2d');
    
    if (window.myPieChart) {
        window.myPieChart.destroy();
    }

    const labels = Object.keys(probabilities);
    const data = Object.values(probabilities).map(prob => {
        const value = parseFloat(prob.replace('%', ''));
        return isNaN(value) ? 0 : value;
    });

    window.myPieChart = new Chart(ctx, {
        type: 'pie',
        data: {
            labels: labels,
            datasets: [{
                data: data,
                backgroundColor: [
                    '#FF6384', '#36A2EB', '#FFCE56', '#4BC0C0', 
                    '#9966FF', '#FF9F40', '#E7E9ED'
                ],
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        font: {
                            size: 12
                        }
                    }
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return `${context.label}: ${context.raw.toFixed(1)}%`;
                        }
                    }
                }
            }
        }
    });
}

// Tahmin İşlemleri
function predictText() {
    const text = $('#inputText').val();
    if (text.length < 50) {
        $('#textResult').html(
            `<div class="alert alert-danger">
                 Lütfen en az 50 karakterlik metin girin!
             </div>`
        );
        return;
    }

    $('#textResult').html(`
        <div class="text-center py-4">
            <div class="loading-spinner text-primary"></div>
            <p class="mt-2">Analiz ediliyor...</p>
        </div>
    `);

    $.ajax({
        type: 'POST',
        url: '/predict',
        data: JSON.stringify({text: text}),
        contentType: 'application/json',
        success: function(response) {
            console.log("Prediction response:", response);
            if (response.error) {
                $('#textResult').html(`
                    <div class="alert alert-danger">
                        ${response.error}
                    </div>
                `);
            } else {
                const historyEntry = `
                    <div class="result-item">
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <h5 class="mb-0">${response.category} <span class="badge bg-primary">%${response.confidence}</span></h5>
                            <small class="text-muted">${new Date().toLocaleString()}</small>
                        </div>
                        <p class="text-muted mb-1">${text.substring(0,100)}...</p>
                        <div class="progress mb-2" style="height: 8px;">
                            <div class="progress-bar bg-primary" 
                                 style="width: ${response.confidence}%"></div>
                        </div>
                        <div class="row">
                            ${Object.entries(response.probabilities).map(([cat, prob]) => `
                                <div class="col-md-4 mb-2">
                                    <div class="d-flex justify-content-between">
                                        <span>${cat}</span>
                                        <span>${prob}</span>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `;
                $('#history').prepend(historyEntry);
                $('#textResult').html(`
                    <div class="alert alert-success">
                        <h5>Tahmin Sonucu: ${response.category}</h5>
                        <p class="mb-0">Güven Seviyesi: %${response.confidence}</p>
                    </div>
                `);
                drawPieChart(response.probabilities);
            }
        },
        error: function(xhr, status, error) {
            console.error("AJAX error:", status, error);
            $('#textResult').html(`
                <div class="alert alert-danger">
                    Sunucuya bağlanılamadı!
                </div>
            `);
        }
    });
}

// Model Eğitimi
let trainingInterval;
function startTraining() {
    $('#trainingProgress').html(
        `<div class="alert alert-info">
             <div class="progress">
                 <div class="progress-bar" role="progressbar" style="width: 0%;" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100">0%</div>
             </div>
             <p class="mt-2">Model eğitimi başlatıldı, lütfen bekleyin...</p>
         </div>`
    );

    $.post('/train', function() {
        trainingInterval = setInterval(checkTrainingStatus, 2000);
    });
}

function checkTrainingStatus() {
    $.get('/training_status', function(response) {
        if (response.status === 'completed') {
            clearInterval(trainingInterval);
            displayTrainingResults(response.results);
            $('#trainingProgress').html(
                `<div class="alert alert-success">
                     Eğitim tamamlandı!
                 </div>`
            );
        } else if (response.status === 'error') {
            clearInterval(trainingInterval);
            $('#trainingProgress').html(
                `<div class="alert alert-danger">
                     Eğitim hatası: ${response.message}
                 </div>`
            );
        } else if (response.status === 'in_progress') {
            const progress = response.progress || 0;
            $('#trainingProgress').html(
                `<div class="alert alert-info">
                     <div class="progress">
                         <div class="progress-bar" role="progressbar" style="width: ${progress}%;"
                               aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100">
                             ${progress}%
                         </div>
                     </div>
                     <p class="mt-2">Eğitim devam ediyor...</p>
                 </div>`
            );
        }
    }).fail(function() {
        clearInterval(trainingInterval);
        $('#trainingProgress').html(
            `<div class="alert alert-danger">
                 Sunucuya bağlanılamadı!
             </div>`
        );
    });
}

function displayTrainingResults(results) {
    if (results.error) {
        $('#trainingResults').html(
            `<div class="alert alert-danger">
                 Eğitim sırasında hata oluştu: ${results.error}
             </div>`
        );
    } else {
        const testReport = results.test_report['weighted avg'];
        $('#trainingResults').html(
            `<div class="alert alert-success">
                 <h5>Eğitim Tamamlandı!</h5>
                 <p>Validation F1 Skor: ${results.score.toFixed(2)}</p>
                 <p>Eğitim Süresi: ${results.time.toFixed(2)} saniye</p>
                 <p>Veri Seti Boyutu: ${results.dataset_size} örnek</p>
                 <h6>Test Seti Performansı:</h6>
                 <p>Precision: ${testReport.precision.toFixed(2)}</p>
                 <p>Recall: ${testReport.recall.toFixed(2)}</p>
                 <p>F1-Score: ${testReport['f1-score'].toFixed(2)}</p>
                 <h6>En İyi Hiperparametreler:</h6>
                 <pre>${JSON.stringify(results.best_params, null, 2)}</pre>
             </div>
             <div class="confusion-matrix">
                 <img src="data:image/png;base64,${results.confusion_matrix}"
                       class="img-fluid" alt="Confusion Matrix">
             </div>`
        );
    }
}

// Veri Ekleme
function addData() {
    const text = $('#newText').val();
    const category = $('#newCategory').val();

    if(text.length < 50) {
        $('#dataStatus').html(`
            <div class="alert alert-danger">
                En az 50 karakter gereklidir!
            </div>
        `);
        return;
    }

    const formData = new FormData();
    formData.append('text', text);
    formData.append('category', category);

    $('#dataStatus').html(`
        <div class="text-center">
            <div class="loading-spinner text-success"></div>
        </div>
    `);

    fetch('/add_data', {
        method: 'POST',
        body: formData
    }).then(response => response.json())
      .then(data => {
          $('#dataStatus').html(`
              <div class="alert alert-success">
                  Veri başarıyla eklendi! Toplam kayıt: ${data.new_count}
              </div>
          `);
          $('#newText').val('');
      })
      .catch(() => {
          $('#dataStatus').html(`
              <div class="alert alert-danger">
                  Veri eklenirken hata oluştu!
              </div>
          `);
      });
}

// Sayfa Yüklendiğinde Tahmin Bölümünü Göster
$(document).ready(() => showSection('predict'));