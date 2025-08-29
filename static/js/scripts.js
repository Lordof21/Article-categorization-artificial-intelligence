// static/js/scripts.js

function showSection(sectionId) {
  $(".content-section").hide();
  $(`#${sectionId}Section`).show();
  $(".nav-link").removeClass("active");
  $(`a[onclick*="${sectionId}"]`).addClass("active");
}

// Pie chart fonksiyonunu güncelle 
let chartInstances = {};
function drawPieChart(probabilities, chartId = "pieChart") {
  let canvas = document.getElementById(chartId);
  if (!canvas) {
    const container =
      chartId === "filePieChart"
        ? document.getElementById("filePieChartContainer")
        : document.getElementById("pieChartContainer");
    canvas = document.createElement("canvas");
    canvas.id = chartId;
    canvas.style.maxWidth = "400px";
    canvas.style.maxHeight = "400px";
    canvas.style.margin = "auto";
    container.appendChild(canvas);
  } else {
    canvas.style.display = "block";
  }
  const ctx = canvas.getContext("2d");
  // Chart.js destroy işlemi için chartInstances objesi kullan
  if (chartInstances[chartId]) {
    chartInstances[chartId].destroy();
  }
  const labels = Object.keys(probabilities);
  const data = Object.values(probabilities).map((prob) => {
    const value = parseFloat(prob.replace("%", ""));
    return isNaN(value) ? 0 : value;
  });
  chartInstances[chartId] = new Chart(ctx, {
    type: "pie",
    data: {
      labels: labels,
      datasets: [
        {
          data: data,
          backgroundColor: [
            "#2563eb",
            "#36A2EB",
            "#FFCE56",
            "#4BC0C0",
            "#9966FF",
            "#FF9F40",
            "#E7E9ED",
          ],
          borderWidth: 1,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: {
          position: "bottom",
          labels: {
            font: { size: 12 },
          },
        },
        tooltip: {
          callbacks: {
            label: function (context) {
              return `${context.label}: ${context.raw.toFixed(1)}%`;
            },
          },
        },
      },
    },
  });
}

function predictText() {
  const text = $("#inputText").val();
  if (text.length < 50) {
    $("#textResult").html(
      `<div class="alert alert-danger">
                 Lütfen en az 50 karakterlik metin girin!
             </div>`
    );
    return;
  }

  $("#textResult").html(`
        <div class="text-center py-4">
            <div class="loading-spinner text-primary"></div>
            <p class="mt-2">Analiz ediliyor...</p>
        </div>
    `);

  $.ajax({
    type: "POST",
    url: "/predict",
    data: JSON.stringify({ text: text }),
    contentType: "application/json",
    success: function (response) {
      // Kategoriye göre renk ve ikon
      const categoryColors = {
        Teknoloji: { color: "#2563eb", icon: "💻" },
        Bilim: { color: "#27ae60", icon: "🔬" },
        Sağlık: { color: "#e67e22", icon: "🩺" },
        Spor: { color: "#e74c3c", icon: "🏅" },
        Siyaset: { color: "#8e44ad", icon: "🏛️" },
        Yazılım: { color: "#16a085", icon: "🖥️" },
        Sanat: { color: "#f39c12", icon: "🎨" },
      };
      const cat = response.category;
      const color = (categoryColors[cat] || { color: "#2563eb", icon: "📄" })
        .color;
      const icon = (categoryColors[cat] || { color: "#2563eb", icon: "📄" })
        .icon;

      let conf = Number(response.confidence);
      if (isNaN(conf) || conf < 0) conf = 0;
      if (conf > 100) conf = 100;
      conf = conf.toFixed(1);

      const badgeStyle = `background:${color};box-shadow:0 2px 8px ${color}33;`;

      const probRows = Object.entries(response.probabilities)
        .map(([cat, prob]) => {
          const c = (categoryColors[cat] || { color: "#bbb" }).color;
          let p = parseFloat(prob.replace("%", ""));
          if (isNaN(p) || p < 0) p = 0;
          if (p > 100) p = 100;
          return `<tr>
                    <td><span style="color:${c};font-weight:600;">${cat}</span></td>
                    <td class="text-end" style="color:${c};font-weight:600;">${p.toFixed(
            1
          )}%</td>
                </tr>`;
        })
        .join("");

      const predictionCard = `
              <div class="prediction-card" style="border-left-color:${color}">
                <div class="d-flex align-items-center mb-2 flex-wrap">
                    <span class="prediction-icon" style="color:${color}">${icon}</span>
                    <span class="fs-5 fw-bold">${cat}</span>
                    <span class="category-badge ms-2" style="${badgeStyle}">Güven: %${conf}</span>
                </div>
                <div class="confidence-bar mb-2">
                  <div class="confidence-bar-inner" style="background:${color};width:${conf}%"></div>
                </div>
                <div class="mb-2 text-muted" style="font-size:0.97rem;word-break:break-word;">${text.substring(
                  0,
                  120
                )}${text.length > 120 ? "..." : ""}</div>
                <table class="prob-table table table-borderless table-sm mb-0">
                    <tbody>
                        ${probRows}
                    </tbody>
                </table>
                <div class="text-end mt-2">
                    <span class="badge bg-light text-secondary" style="font-size:0.85rem;">
                        ${new Date().toLocaleString()}
                    </span>
                </div>
              </div>
            `;
      $("#pieChartContainer").html("");
      drawPieChart(response.probabilities, "pieChart");
      $("#textResult").html(predictionCard);
      $("#history").prepend(predictionCard);
    },
    error: function (xhr, status, error) {
      $("#textResult").html(`
                <div class="alert alert-danger">
                    Sunucuya bağlanılamadı!
                </div>
            `);
    },
  });
}

let trainingInterval;
function startTraining() {
  $("#trainingProgress").html(`
        <div class="alert alert-info">
            <div class="progress">
                <div class="progress-bar" role="progressbar" style="width: 0%;" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100">0%</div>
            </div>
            <p class="mt-2">Model eğitimi başlatıldı, lütfen bekleyin...</p>
        </div>
    `);
  $.post("/train", function () {
    trainingInterval = setInterval(checkTrainingStatus, 2000);
  });
}

function checkTrainingStatus() {
  $.get("/training_status")
    .done(function (response) {
      if (response.status === "completed") {
        clearInterval(trainingInterval);
        displayTrainingResults(response.results);
        $("#trainingProgress").html(
          `<div class="alert alert-success">Eğitim tamamlandı!</div>`
        );
        updateModelInfo(response.results.score, new Date().toLocaleString());
      } else if (response.status === "error") {
        clearInterval(trainingInterval);
        $("#trainingProgress").html(
          `<div class="alert alert-danger">${response.message}</div>`
        );
      } else {
        const progress = response.progress || 0;
        $("#trainingProgress").html(`
                <div class="alert alert-info">
                    <div class="progress">
                        <div class="progress-bar" style="width: ${progress}%;">${progress}%</div>
                    </div>
                    <p class="mt-2">Eğitim devam ediyor...</p>
                </div>
            `);
      }
    })
    .fail(function () {
      clearInterval(trainingInterval);
      $("#trainingProgress").html(
        `<div class="alert alert-danger">Sunucuya bağlanılamadı!</div>`
      );
    });
}

function displayTrainingResults(results) {
  const testReport = results.test_report["weighted avg"];
  $("#trainingResults").html(`
        <div class="alert alert-success">
            <h5>Eğitim Tamamlandı!</h5>
            <p>Validation F1 Skor: ${results.score.toFixed(2)}</p>
            <p>Eğitim Süresi: ${results.time.toFixed(2)} saniye</p>
            <p>Veri Seti Boyutu: ${results.dataset_size} örnek</p>
            <h6>Test Seti Performansı:</h6>
            <p>Precision: ${testReport.precision.toFixed(2)}</p>
            <p>Recall: ${testReport.recall.toFixed(2)}</p>
            <p>F1-Score: ${testReport["f1-score"].toFixed(2)}</p>
            <h6>En İyi Hiperparametreler:</h6>
            <pre>${JSON.stringify(results.best_params, null, 2)}</pre>
        </div>
        <div class="confusion-matrix">
            <img src="data:image/png;base64,${
              results.confusion_matrix
            }" class="img-fluid" alt="Confusion Matrix">
        </div>
    `);
}

function addData() {
  const text = $("#newText").val();
  const category = $("#newCategory").val();
  if (text.length < 50) {
    $("#dataStatus").html(
      `<div class="alert alert-danger">En az 50 karakter gereklidir!</div>`
    );
    return;
  }
  const formData = new FormData();
  formData.append("text", text);
  formData.append("category", category);
  $("#dataStatus").html(
    `<div class="text-center"><div class="loading-spinner text-success"></div></div>`
  );
  fetch("/add_data", {
    method: "POST",
    body: formData,
  })
    .then((response) => response.json())
    .then((data) => {
      $("#dataStatus").html(
        `<div class="alert alert-success">Veri başarıyla eklendi! Toplam kayıt: ${data.new_count}</div>`
      );
      $("#newText").val("");
    })
    .catch(() => {
      $("#dataStatus").html(
        `<div class="alert alert-danger">Veri eklenirken hata oluştu!</div>`
      );
    });
}

document.getElementById("fileInput").addEventListener("change", function (e) {
  $("#fileName").text(e.target.files[0].name);
  $("#analyzeBtn").prop("disabled", false);
});

function predictFile() {
  const fileInput = document.getElementById("fileInput");
  if (!fileInput.files[0]) {
    alert("Lütfen önce bir dosya seçin!");
    return;
  }
  const formData = new FormData();
  formData.append("file", fileInput.files[0]);
  $("#fileResults").html(`
        <div class="text-center py-4">
            <div class="loading-spinner text-primary"></div>
            <p class="mt-2">Dosya analiz ediliyor...</p>
        </div>
    `);
  fetch("/predict", {
    method: "POST",
    body: formData,
  })
    .then(async (response) => {
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || "Bilinmeyen hata");
      }
      return response.json();
    })
    .then((data) => {
      // Prediction cardlar ve pasta grafiği için ayrı alanlar
      $("#fileResults").html("");
      let htmlContent = "";
      let lastProbabilities = null;
      data.predictions.forEach((pred, index) => {
        lastProbabilities = pred.probabilities;
        // Responsive prediction card
        const categoryColors = {
          Teknoloji: { color: "#3498db", icon: "💻" },
          Bilim: { color: "#27ae60", icon: "🔬" },
          Sağlık: { color: "#e67e22", icon: "🩺" },
          Spor: { color: "#e74c3c", icon: "🏅" },
          Siyaset: { color: "#8e44ad", icon: "🏛️" },
          Yazılım: { color: "#16a085", icon: "🖥️" },
          Sanat: { color: "#f39c12", icon: "🎨" },
        };
        const cat = pred.category;
        const color = (categoryColors[cat] || { color: "#3498db", icon: "📄" })
          .color;
        const icon = (categoryColors[cat] || { color: "#3498db", icon: "📄" })
          .icon;
        let conf = Number(pred.confidence);
        if (isNaN(conf) || conf < 0) conf = 0;
        if (conf > 100) conf = 100;
        conf = conf.toFixed(1);
        const badgeStyle = `background:${color};box-shadow:0 2px 8px ${color}33;`;
        const probRows = Object.entries(pred.probabilities)
          .map(([cat, prob]) => {
            const c = (categoryColors[cat] || { color: "#bbb" }).color;
            let p = parseFloat(prob.replace("%", ""));
            if (isNaN(p) || p < 0) p = 0;
            if (p > 100) p = 100;
            return `<tr>
                    <td><span style="color:${c};font-weight:600;">${cat}</span></td>
                    <td class="text-end" style="color:${c};font-weight:600;">${p.toFixed(
              1
            )}%</td>
                </tr>`;
          })
          .join("");
        htmlContent += `
              <div class="prediction-card" style="border-left-color:${color}">
                <div class="d-flex align-items-center mb-2 flex-wrap">
                    <span class="prediction-icon" style="color:${color}">${icon}</span>
                    <span class="fs-5 fw-bold">${cat}</span>
                    <span class="category-badge ms-2" style="${badgeStyle}">Güven: %${conf}</span>
                </div>
                <div class="confidence-bar mb-2">
                  <div class="confidence-bar-inner" style="background:${color};width:${conf}%"></div>
                </div>
                <div class="mb-2 text-muted" style="font-size:0.97rem;word-break:break-word;">${pred.text.substring(
                  0,
                  120
                )}${pred.text.length > 120 ? "..." : ""}</div>
                <table class="prob-table table table-borderless table-sm mb-0">
                    <tbody>
                        ${probRows}
                    </tbody>
                </table>
                <div class="text-end mt-2">
                    <span class="badge bg-light text-secondary" style="font-size:0.85rem;">
                        ${new Date().toLocaleString()}
                    </span>
                </div>
              </div>
            `;
      });
      $("#fileResults").html(htmlContent);
      // Dosya tahmini için ayrı pie chart
      if (lastProbabilities) {
        drawPieChart(lastProbabilities, "filePieChart");
      }
    })
    .catch((error) => {
      $("#fileResults").html(
        `<div class="alert alert-danger">Dosya analiz hatası: ${error.message}</div>`
      );
    });
}

// Model eğitiminden sonra doldurmak için
function updateModelInfo(score, date) {
  $("#modelInfo").show();
  $("#modelAccuracy").text((score * 100).toFixed(2) + "%");
  $("#modelTrainDate").text(date);
  // Kalıcı olarak sakla
  localStorage.setItem("modelAccuracy", (score * 100).toFixed(2) + "%");
  localStorage.setItem("modelTrainDate", date);
}

// Sayfa yüklenince model doğruluk/tarihi varsa göster
$(document).ready(() => {
  showSection("predict");
  $("#pieChart").hide();
  const acc = localStorage.getItem("modelAccuracy");
  const dt = localStorage.getItem("modelTrainDate");
  if (acc && dt) {
    $("#modelInfo").show();
    $("#modelAccuracy").text(acc);
    $("#modelTrainDate").text(dt);
  }
});

// Mobilde menüden bir linke tıklanınca sidebar'ı kapat
function toggleSidebarIfMobile(e) {
  if (window.innerWidth < 992) {
    setTimeout(() => {
      document.querySelector(".sidebar").classList.remove("show");
    }, 150);
  }
}
