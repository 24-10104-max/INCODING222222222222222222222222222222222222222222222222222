// Global State
let currentTrack = 'A';
let drinks = {
  soju: 0,
  beer: 0,
  makgeolli: 0
};
let customDrinks = []; // Stores dynamically added custom drinks
let activeFoodBooster = null; // Stores currently active food booster { id, name, reduction, ingredient }
let baselineRemainingSeconds = 0; // Baseline remaining time in seconds (booster OFF)
let countdownInterval = null;
let currentBacValue = 0.0;
let peakBacValue = 0.0;
let calculationInputs = {}; // Stores the inputs for display in Step 5

// [식품공학-미적분 융합: 미카엘리스-멘텐 동역학 기반 알코올 분해 모델링]
function calculateEnzymeKinetics(currentBac, isBoosterOn) {
    // 1. 미카엘리스-멘텐 미분방정식: d[S]/dt = - (Vmax * [S]) / (Km + [S])
    // 여기서 기질 [S]는 혈중 알코올 농도(currentBac)를 의미함.
    
    // 2. 간세포 내 알코올 탈수소효소(ADH/ALDH)의 동역학 상수 설정 (정량적 모델링)
    let Vmax = 0.015; // 최대 반응 속도 (시간당 분해 가능한 최대 알코올 농도 %)
    let Km = 0.005;   // 미카엘리스 상수 (최대 속도의 절반에 도달하는 기질 농도 %)

    // 3. 사용자의 고3 생기부 안전 보수주의 원칙 적용:
    // 일반적인 환경보다 효소의 기질 친화도(Km)가 낮거나 효소 농도가 부족한 최악의 조건(보수적 세팅)을 가정하여
    // 효소 활성 가중치를 계산함으로써 대기 타이머를 안전하게 연장함.
    if (!isBoosterOn) {
        Vmax = 0.010; // 보수적 접근을 위해 Vmax를 하향 조정 (시간당 0.010% 소실률의 근거)
    } else {
        // [3단계 푸드 부스터 인터랙션 반영] 
        // 특정 식품공학 처방 푸드(L-시스테인, 아스파라긴산 등) 섭취 시, 
        // 효소 활성화 에너지가 낮아지거나 효소-기질 복합체(ES) 형성이 촉진되는 효과를 수학적으로 시뮬레이션함.
        // 결과적으로 Vmax가 15% 상승하는 효과를 주어 d[S]/dt(분해 속도)를 가속화함.
        Vmax = Vmax * 1.15; 
    }

    // 4. 현재 농도([S])에 따른 실시간 기질 대사 속도 결정 (수학적 판정)
    // - 고농도 구간 ([S] >> Km): Km이 무시되므로 d[S]/dt ≒ -Vmax (0차 반응, 기질 농도와 무관하게 일정 속도로 분해)
    // - 저농도 구간 ([S] << Km): [S]가 분해될수록 속도가 급격히 감소함 (1차 반응 역학)
    let reactionRate = (Vmax * currentBac) / (Km + currentBac);

    // 5. 현재 반응 속도를 기반으로 완전 해독(currentBac -> 0)까지 필요한 잔여 시간 계산
    // 연속적인 미분방정식 d[S]/dt를 이산 시간 타이머(1초 단위 차감)로 변환하여 실시간 카운트다운 구현
    let remainingHours = currentBac / reactionRate;

    return {
        rate: reactionRate,
        hours: remainingHours,
        vmax: Vmax,
        km: Km,
        modelType: currentBac > Km ? "0차 반응(포화 상태)" : "1차 반응(감속 상태)"
    };
}

// On Page Load
document.addEventListener('DOMContentLoaded', () => {
  // Setup standard values
  resetCalculation();
});

// Switch between Track A and Track B
function switchTrack(track) {
  currentTrack = track;
  
  // Toggle tab buttons
  document.getElementById('tab-a').classList.toggle('active', track === 'A');
  document.getElementById('tab-a').setAttribute('aria-selected', track === 'A');
  document.getElementById('tab-b').classList.toggle('active', track === 'B');
  document.getElementById('tab-b').setAttribute('aria-selected', track === 'B');
  
  // Toggle tab panels
  document.getElementById('panel-a').classList.toggle('active', track === 'A');
  document.getElementById('panel-b').classList.toggle('active', track === 'B');
  
  // Hide results on track switch to prompt recalculation
  document.getElementById('results-dashboard').classList.add('hidden');
  resetCalculation();
}

// Adjust drink counter
function adjustDrink(type, change) {
  const input = document.getElementById(`count-${type}`);
  let val = parseInt(input.value) || 0;
  val = Math.max(0, val + change);
  input.value = val;
  drinks[type] = val;
}

// Show the form to add a custom drink
function showCustomDrinkForm() {
  document.getElementById('custom-drink-form').classList.remove('hidden');
}

// Hide the form to add a custom drink
function hideCustomDrinkForm() {
  document.getElementById('custom-drink-form').classList.add('hidden');
  // Clear inputs
  document.getElementById('custom-name').value = '';
  document.getElementById('custom-abv').value = '';
  document.getElementById('custom-size').value = '';
}

// Add a custom drink to the list
function addCustomDrink() {
  const nameInput = document.getElementById('custom-name');
  const abvInput = document.getElementById('custom-abv');
  const sizeInput = document.getElementById('custom-size');

  const name = nameInput.value.trim();
  const abv = parseFloat(abvInput.value);
  const size = parseInt(sizeInput.value);

  // Validation
  if (!name) {
    alert('주종 이름을 입력해 주세요.');
    return;
  }
  if (isNaN(abv) || abv <= 0 || abv > 100) {
    alert('올바른 도수(0.1% ~ 100%)를 입력해 주세요.');
    return;
  }
  if (isNaN(size) || size <= 0) {
    alert('올바른 1잔 용량(ml)을 입력해 주세요.');
    return;
  }

  // Create a unique ID for the custom drink
  const id = 'custom_' + Date.now();
  
  // Push to customDrinks state
  customDrinks.push({
    id: id,
    name: name,
    abv: abv,
    size: size,
    count: 1 // default to 1 serving when added
  });

  // Re-render and close form
  renderCustomDrinks();
  hideCustomDrinkForm();
}

// Adjust custom drink count
function adjustCustomDrink(id, change) {
  const drink = customDrinks.find(d => d.id === id);
  if (drink) {
    drink.count = Math.max(0, drink.count + change);
    
    // Update input element directly for smoothness
    const countInput = document.getElementById(`count-${id}`);
    if (countInput) {
      countInput.value = drink.count;
    }
  }
}

// Delete custom drink from list
function deleteCustomDrink(id) {
  customDrinks = customDrinks.filter(d => d.id !== id);
  renderCustomDrinks();
}

// Render the list of custom drinks
function renderCustomDrinks() {
  const container = document.getElementById('custom-drinks-container');
  container.innerHTML = '';

  customDrinks.forEach(drink => {
    const row = document.createElement('div');
    row.className = 'drink-counter-row';
    row.innerHTML = `
      <div class="drink-info">
        <span class="drink-emoji">🥃</span>
        <div>
          <div class="drink-name">${drink.name}</div>
          <div class="drink-spec">${drink.abv.toFixed(1)}% | 잔 (${drink.size}ml)</div>
        </div>
      </div>
      <div class="counter-controls">
        <button type="button" class="btn-counter" onclick="adjustCustomDrink('${drink.id}', -1)">-</button>
        <input type="number" id="count-${drink.id}" class="drink-count-input" value="${drink.count}" min="0" max="99" readonly>
        <button type="button" class="btn-counter" onclick="adjustCustomDrink('${drink.id}', 1)">+</button>
        <button type="button" class="btn-delete" onclick="deleteCustomDrink('${drink.id}')" title="삭제">🗑️</button>
      </div>
    `;
    container.appendChild(row);
  });
}


// Reset calculations and state
function resetCalculation() {
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  activeFoodBooster = null;
  const timerDisplay = document.getElementById('countdown-timer');
  if (timerDisplay) {
    timerDisplay.classList.remove('booster-active');
  }
}

// Perform Hangover Calculation
function calculateHangover() {
  resetCalculation();
  
  let weight = 70;
  let elapsed = 0;
  let currentBac = 0.0;
  let peakBac = 0.0;
  
  if (currentTrack === 'A') {
    // Track A: Calculation based on drinks
    const genderEl = document.querySelector('input[name="gender"]:checked');
    const gender = genderEl ? genderEl.value : 'male';
    const weightInput = document.getElementById('weight-a');
    weight = parseFloat(weightInput.value) || 70;
    const elapsedInput = document.getElementById('elapsed-time');
    elapsed = parseFloat(elapsedInput.value) || 0;
    
    // Save details for formula breakdown (including deep copy of custom drinks)
    calculationInputs = {
      gender: gender === 'male' ? '남성' : '여성',
      genderFactor: gender === 'male' ? 0.86 : 0.64,
      weight: weight,
      elapsed: elapsed,
      drinks: { ...drinks },
      customDrinks: customDrinks.map(d => ({ ...d }))
    };
    
    // Calculate Total Alcohol (g)
    // Soju: 16.5%, 50ml glass -> 50 * 0.165 * 0.8 = 6.6g per glass
    // Beer: 4.5%, 500ml can -> 500 * 0.045 * 0.8 = 18g per can
    // Makgeolli: 6.0%, 750ml bottle -> 750 * 0.06 * 0.8 = 36g per bottle
    const sojuAlcohol = drinks.soju * 50 * 0.165 * 0.8;
    const beerAlcohol = drinks.beer * 500 * 0.045 * 0.8;
    const makgeolliAlcohol = drinks.makgeolli * 750 * 0.06 * 0.8;
    
    // Custom drinks alcohol calculation
    let customAlcohol = 0;
    customDrinks.forEach(drink => {
      customAlcohol += drink.count * drink.size * (drink.abv / 100) * 0.8;
    });
    
    const totalAlcoholGrams = sojuAlcohol + beerAlcohol + makgeolliAlcohol + customAlcohol;
    
    calculationInputs.totalAlcoholGrams = totalAlcoholGrams;
    calculationInputs.sojuAlcohol = sojuAlcohol;
    calculationInputs.beerAlcohol = beerAlcohol;
    calculationInputs.makgeolliAlcohol = makgeolliAlcohol;
    calculationInputs.customAlcohol = customAlcohol;
    
    if (totalAlcoholGrams === 0) {
      alert("마신 술의 양을 1개 이상 입력해 주세요.");
      return;
    }
    
    // Peak BAC (%) = Alcohol (g) / (Weight (kg) * GenderFactor)
    const genderFactor = gender === 'male' ? 0.86 : 0.64;
    peakBac = totalAlcoholGrams / (weight * genderFactor);
    peakBacValue = peakBac;
    
    // Current BAC = Peak BAC - (0.010 * Elapsed Time)
    // Bound to 0
    currentBac = peakBac - (0.010 * elapsed);
    if (currentBac < 0) currentBac = 0;
    currentBacValue = currentBac;
    
  } else {
    // Track B: Calculation based on Breathalyzer
    const weightInput = document.getElementById('weight-b');
    weight = parseFloat(weightInput.value) || 70;
    const bacInput = document.getElementById('measured-bac');
    currentBac = parseFloat(bacInput.value) || 0.0;
    
    if (currentBac <= 0) {
      alert("0보다 큰 혈중 알코올 농도를 입력해 주세요.");
      return;
    }
    
    peakBac = currentBac; // Assumed as peak for visualization/text
    peakBacValue = peakBac;
    currentBacValue = currentBac;
    
    calculationInputs = {
      weight: weight,
      elapsed: 0,
      currentBac: currentBac,
      peakBac: currentBac
    };
  }
  
  // Calculate remaining time in hours using the Michaelis-Menten kinetics model
  const kinetics = calculateEnzymeKinetics(currentBac, false);
  const remainingHours = kinetics.hours;
  baselineRemainingSeconds = Math.round(remainingHours * 3600);
  
  // Render Dashboard
  const resultsDashboard = document.getElementById('results-dashboard');
  resultsDashboard.classList.remove('hidden');
  
  // Update view elements
  updateDashboardDisplay();
  
  // Scroll to dashboard
  resultsDashboard.scrollIntoView({ behavior: 'smooth', block: 'start' });
  
  // Start countdown timer
  startTimer();
}

// Start the real-time countdown timer
function startTimer() {
  if (countdownInterval) clearInterval(countdownInterval);
  
  countdownInterval = setInterval(() => {
    if (baselineRemainingSeconds > 0) {
      baselineRemainingSeconds--;
      updateTimerDisplay();
    } else {
      clearInterval(countdownInterval);
      baselineRemainingSeconds = 0;
      updateTimerDisplay();
    }
  }, 1000);
}

// Update the Step 3 booster card status display
function updateBoosterStatusCard() {
  const badge = document.getElementById('booster-status-badge');
  const content = document.getElementById('booster-status-content');
  
  if (!badge || !content) return;
  
  if (activeFoodBooster) {
    badge.className = "booster-badge-active";
    badge.textContent = "활성화";
    
    content.innerHTML = `
      <div class="booster-status-info">
        <p class="booster-status-text">🔥 섭취한 푸드: <span>${activeFoodBooster.name}</span></p>
        <p class="booster-desc">
          해독 활성 물질인 <strong>'${activeFoodBooster.ingredient}'</strong>이(가) 주입되었습니다. 
          간 대사 효율이 비약적으로 상승하여 잔여 해독 시간이 즉시 <strong>${Math.round(activeFoodBooster.reduction * 100)}% 단축</strong>되었습니다.
        </p>
        <button type="button" class="btn-booster-cancel" onclick="cancelFoodBooster()">섭취 취소 ↩</button>
      </div>
    `;
  } else {
    badge.className = "booster-badge-inactive";
    badge.textContent = "비활성";
    content.innerHTML = `
      <p class="booster-desc">아래의 4단계 처방전 식품 카드에서 드신 음식을 선택해 주세요. 해당 음식의 해독 성분이 반영되어 타이머가 실시간 단축됩니다.</p>
    `;
  }
}

// Activating a food booster
function eatFood(foodId, foodName, reduction, ingredient) {
  activeFoodBooster = {
    id: foodId,
    name: foodName,
    reduction: reduction,
    ingredient: ingredient
  };
  
  // Show scientific popup alert
  alert(`⚡ ${foodName} 섭취 완료!\n"${ingredient} 성분"이 간 효소를 도와 해독 시간이 ${Math.round(reduction * 100)}% 단축됩니다!`);
  
  // Update UI Elements
  updateBoosterStatusCard();
  
  const timerDisplay = document.getElementById('countdown-timer');
  if (timerDisplay) {
    timerDisplay.classList.add('booster-active');
  }
  
  updateTimerDisplay();
  updateNarrativeText();
  updateFormulaBreakdown();
  updatePrescriptionCard(); // Re-render to show active checkmark on card
}

// Canceling food booster
function cancelFoodBooster() {
  activeFoodBooster = null;
  
  updateBoosterStatusCard();
  
  const timerDisplay = document.getElementById('countdown-timer');
  if (timerDisplay) {
    timerDisplay.classList.remove('booster-active');
  }
  
  updateTimerDisplay();
  updateNarrativeText();
  updateFormulaBreakdown();
  updatePrescriptionCard(); // Re-render to clear active checkmark on card
}

// Get booster adjusted remaining seconds
function getAdjustedSeconds() {
  if (activeFoodBooster) {
    return Math.round(baselineRemainingSeconds * (1 - activeFoodBooster.reduction));
  }
  return baselineRemainingSeconds;
}

// Update countdown timer and completion date on screen
function updateTimerDisplay() {
  const adjustedSeconds = getAdjustedSeconds();
  const timerDisplay = document.getElementById('countdown-timer');
  
  if (adjustedSeconds <= 0) {
    timerDisplay.textContent = "00:00:00";
    return;
  }
  
  const h = Math.floor(adjustedSeconds / 3600);
  const m = Math.floor((adjustedSeconds % 3600) / 60);
  const s = adjustedSeconds % 60;
  
  timerDisplay.textContent = `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
}

// Update the narrative and alert box in Step 2
function updateDashboardDisplay() {
  updateTimerDisplay();
  updateAlertBox();
  updateNarrativeText();
  updateBoosterStatusCard();
  updatePrescriptionCard();
  updateFormulaBreakdown();
}

function updateAlertBox() {
  const alertBox = document.getElementById('bac-alert-box');
  const bac = currentBacValue;
  
  alertBox.className = "alert-box"; // Reset
  
  if (bac >= 0.08) {
    alertBox.classList.add('alert-danger');
    alertBox.innerHTML = `
      <div class="alert-title">🚨 법적 경고: 운전면허 취소 대상</div>
      <div class="alert-content">
        현재 혈중 알코올 농도가 0.08% 이상으로 <strong>운전면허취소</strong> 처분에 해당됩니다.
        <br>"가족의 행복은 당신의 안전한 귀가입니다. 음주운전 절대 하지 마십시오!"
      </div>
    `;
  } else if (bac >= 0.03) {
    alertBox.classList.add('alert-warning');
    alertBox.innerHTML = `
      <div class="alert-title">⚠️ 법적 경고: 운전면허 정지 대상</div>
      <div class="alert-content">
        현재 혈중 알코올 농도가 0.03% 이상으로 <strong>운전면허정지</strong> 처분에 해당됩니다.
        <br>"가족의 행복은 당신의 안전한 귀가입니다. 음주운전 절대 하지 마십시오!"
      </div>
    `;
  } else {
    alertBox.classList.add('alert-safe');
    alertBox.innerHTML = `
      <div class="alert-title">✅ 안전 상태 (운전 금지 권고)</div>
      <div class="alert-content">
        현재 혈중 알코올 농도가 법적 단속 기준(0.03%) 미만입니다.
        <br>하지만 숙취가 남아있거나 미세 잔류 알코올이 있을 수 있으므로 완전 해독 전까지는 운전을 삼가세요.
      </div>
    `;
  }
}

function updateNarrativeText() {
  const narrativeBox = document.getElementById('bac-narrative-text');
  const bac = currentBacValue;
  const adjustedSeconds = getAdjustedSeconds();
  
  // Calculation of display remaining time
  const remHours = Math.floor(adjustedSeconds / 3600);
  const remMinutes = Math.floor((adjustedSeconds % 3600) / 60);
  
  // Calculate completion date/time
  const completionDate = new Date(Date.now() + adjustedSeconds * 1000);
  let cHours = completionDate.getHours();
  const ampm = cHours >= 12 ? '오후' : '오전';
  cHours = cHours % 12;
  cHours = cHours ? cHours : 12; // 0 becomes 12
  const cMinutes = completionDate.getMinutes().toString().padStart(2, '0');
  const formattedCompletionTime = `${ampm} ${cHours}시 ${cMinutes}분`;
  
  // Calculation of original total time needed (from peak bac)
  const totalHoursNeeded = peakBacValue / 0.010;
  const totHours = Math.floor(totalHoursNeeded);
  const totMinutes = Math.round((totalHoursNeeded - totHours) * 60);
  
  let statusText = "";
  if (bac >= 0.08) {
    statusText = '<span class="highlight-red">면허취소 기준을 초과</span>하였습니다';
  } else if (bac >= 0.03) {
    statusText = '<span class="highlight-red">면허정지 기준을 초과</span>하였습니다';
  } else {
    statusText = '면허단속 기준(0.03%) 미만인 상태입니다';
  }
  
  let timeIntro = "";
  if (currentTrack === 'A') {
    timeIntro = `음주 <span class="highlight-white">${calculationInputs.elapsed}시간 후</span> 기준`;
  } else {
    timeIntro = `음주측정기 수치 입력 기준`;
  }
  
  narrativeBox.innerHTML = `
    ${timeIntro}, 현재 혈중 알코올 농도는 <span class="highlight-cyan">${bac.toFixed(3)}%</span>로 ${statusText}.
    <br>완전 분해까지 <span class="highlight-cyan">${remHours}시간 ${remMinutes}분</span> 남았으며, 
    오늘 <span class="highlight-cyan">${formattedCompletionTime}</span>에 분해 완료 예정입니다.
    <br>
    <p class="small-desc">
      ※ 참고로 음주 직후 기준 최고 혈중 알콜 농도는 <span class="highlight-white">${peakBacValue.toFixed(3)}%</span> 이며, 
      완전분해에는 총 <span class="highlight-white">${totHours}시간 ${totMinutes}분</span> 소요됩니다.
      <br>(※ 본 타이머는 개인차를 고려하여 가장 보수적인 기준인 시간당 0.010% 분해로 안전하게 설계되었습니다.)
    </p>
  `;
}

// Update the Food Engineering Prescription Card (Step 4)
function updatePrescriptionCard() {
  const title = document.getElementById('rx-title');
  const gridContainer = document.getElementById('rx-details-grid');
  
  const barAmino = document.getElementById('gauge-bar-amino');
  const barHydration = document.getElementById('gauge-bar-hydration');
  const barSugar = document.getElementById('gauge-bar-sugar');
  
  const valAmino = document.getElementById('gauge-val-amino');
  const valHydration = document.getElementById('gauge-val-hydration');
  const valSugar = document.getElementById('gauge-val-sugar');
  
  const bac = currentBacValue;
  
  let rxData = {
    title: "",
    amino: 0,
    hydration: 0,
    sugar: 0,
    cards: []
  };
  
  if (bac < 0.03) {
    rxData.title = "🍯 알코올 당 대사 속도 부스터 처방전";
    rxData.amino = 40;
    rxData.hydration = 60;
    rxData.sugar = 100;
    rxData.cards = [
      {
        id: 'banana',
        type: 'meal',
        typeLabel: '든든한 식사류',
        name: '신선한 바나나',
        title: '🍌 신선한 바나나',
        reduction: 0.08,
        ingredient: '칼륨 이온',
        desc: "술을 마시면 이뇨 작용 때문에 오줌이 자주 마렵고 몸속 전해질이 다 빠져나가. 바나나에 많은 '칼륨(K+) 이온'은 세포 속으로 수분을 다시 꽉 잡아당겨서, 탈수 때문에 생기는 찌릿찌릿한 두통을 직빵으로 해결해줘."
      },
      {
        id: 'honey_water',
        type: 'drink',
        typeLabel: '가벼운 음료류',
        name: '천연 과당 꿀물',
        title: '🍯 천연 과당 꿀물',
        reduction: 0.10,
        ingredient: '과당',
        desc: "술 깨려면 '당분'이 필수야. 꿀물 속에 가득한 과당은 간세포 안에서 알코올 분해 반응을 도와주는 '조효소(NAD+)'를 엄청나게 빠르게 재생산해내는 천연 촉매제 역할을 해. 간의 해독 공장에 연료를 들이붓는 셈이지!"
      },
      {
        id: 'choco_milk',
        type: 'store',
        typeLabel: '편의점 조합',
        name: '편의점 초코우유',
        title: '🥛 편의점 초코우유',
        reduction: 0.07,
        ingredient: '당분과 알칼리 성분',
        desc: "술을 마시면 우리 몸의 혈액이 산성으로 변하면서 피곤해지는데, 우유의 알칼리 성분이 이를 정상 수치(pH)로 돌려놔줘. 게다가 초콜릿의 당분이 간의 에너지원을 급속 충전해준단다."
      }
    ];
  } else if (bac < 0.08) {
    rxData.title = "🍳 알코올 독소(아세트알데히드) 저격 처방전";
    rxData.amino = 80;
    rxData.hydration = 60;
    rxData.sugar = 50;
    rxData.cards = [
      {
        id: 'egg_roll',
        type: 'meal',
        typeLabel: '든든한 식사류',
        name: '북어 계란말이',
        title: '🍳 북어 계란말이',
        reduction: 0.12,
        ingredient: 'L-시스테인',
        desc: "알코올이 처음 분해되면 '아세트알데히드'라는 지독한 독성 물질이 나와서 속을 울렁거리게 해. 달걀노른자에 많은 'L-시스테인' 아미노산은 이 독소 분자를 자석처럼 착 붙잡아서 몸 밖으로 끌고 나가는 청소부야."
      },
      {
        id: 'hovenia_tea',
        type: 'drink',
        typeLabel: '가벼운 음료류',
        name: '진한 헛개차',
        title: '🍵 진한 헛개차',
        reduction: 0.10,
        ingredient: '헛개나무 열매 성분',
        desc: "헛개나무 열매의 핵심 성분은 우리 간세포 안에 있는 알코올 분해 효소(ADH)와 아세트알데히드 분해 효소(ALDH)의 대사 스위치를 강제로 ON 해버려. 효소의 일꾼 수를 순간적으로 2배 늘려주는 물질이야."
      },
      {
        id: 'gamdong_egg',
        type: 'store',
        typeLabel: '편의점 조합',
        name: '편의점 감동란 2개',
        title: '🥚 편의점 감동란 2개',
        reduction: 0.11,
        ingredient: '필수 아미노산',
        desc: "삶은 달걀의 단백질은 우리 몸에 흡수가 아주 잘 돼. 알코올 해독하느라 상처받고 지친 간세포를 빠르게 복구하고 수리하는 최고의 재료(필수 아미노산)를 공급해주는 거야."
      }
    ];
  } else if (bac < 0.20) {
    rxData.title = "🍲 간세포 소생 및 위벽 보호 처방전";
    rxData.amino = 100;
    rxData.hydration = 80;
    rxData.sugar = 60;
    rxData.cards = [
      {
        id: 'pollack_soup',
        type: 'meal',
        typeLabel: '든든한 식사류',
        name: '맑은 황태 콩나물해장국',
        title: '🍲 맑은 황태 콩나물해장국',
        reduction: 0.15,
        ingredient: '아스파라긴산과 메티오닌',
        desc: "콩나물 뿌리에 많은 '아스파라긴산'과 황태의 '메티오닌'은 간의 독소 분해 회로를 한계치까지 돌려주는 특급 연료야. 지쳐 쓰러지기 직전인 간의 해독 공장을 풀가동시켜서 해독 시간을 가장 많이 줄여줘."
      },
      {
        id: 'mushroom_porridge',
        type: 'drink',
        typeLabel: '가벼운 음료류',
        name: '부드러운 버섯 계란죽',
        title: '🥣 부드러운 버섯 계란죽',
        reduction: 0.10,
        ingredient: '죽 (소화 에너지 분배)',
        desc: "지금 네 위장은 알코올에 헐어서 엄청 예민해진 상태야. 소화하기 편한 죽을 먹으면, 우리 몸이 소화시키는 데 힘을 쓰는 대신 오직 '간에서 술 깨는 일'에만 모든 에너지를 집중할 수 있도록 도와줘."
      },
      {
        type: 'warning',
        typeLabel: '식품공학 절대 경고',
        title: '🚫 짬뽕/라면 절대 금지!',
        desc: "속 쓰리다고 매운 짬뽕이나 붉은 라면 먹으면 절대 안 돼! 고추기름과 캡사이신이 알코올 때문에 이미 느슨해진 위벽 세포를 직접 때려 부숴서 위염이나 위궤양을 유발하니까 무조건 하얗고 맑은 국물을 먹어야 해!"
      }
    ];
  } else {
    rxData.title = "🚨 응급 비상! 세포 속 수분 급속 심폐소생 처방전";
    rxData.amino = 60;
    rxData.hydration = 100;
    rxData.sugar = 100;
    rxData.cards = [
      {
        id: 'pear_juice',
        type: 'meal',
        typeLabel: '든든한 식사류',
        name: '시원하게 갈아만든 배',
        title: '🍐 시원하게 갈아만든 배',
        reduction: 0.12,
        ingredient: '소르비톨',
        desc: "배에 들어있는 '소르비톨'이라는 성분은 알코올이 몸에 흡수되는 속도를 늦추고, 간이 우회해서 술을 깰 수 있도록 지름길을 열어주는 신기한 효소 촉진제야."
      },
      {
        id: 'tomato_juice',
        type: 'drink',
        typeLabel: '가벼운 음료류',
        name: '토마토 주스',
        title: '🍅 토마토 주스',
        reduction: 0.10,
        ingredient: '라이코펜',
        desc: "술이 분해될 때 간세포를 마구 파괴하는 '유해 활성산소'가 엄청나게 뿜어져 나와. 토마토의 빨간색 성분인 '라이코펜'은 이 활성산소를 찌그러뜨려서 간세포막이 망가지는 걸 온몸으로 막아주는 항산화 방패란다."
      },
      {
        id: 'sports_drink',
        type: 'store',
        typeLabel: '편의점 조합',
        name: '포카리스웨트 등 이온음료',
        title: '🥤 포카리스웨트 등 이온음료',
        reduction: 0.13,
        ingredient: '삼투압 이온',
        desc: "지금 네 간은 밥이나 고기 같은 음식을 소화할 힘이 전혀 없어. 우리 몸의 혈액(혈장)과 농도가 똑같은 '삼투압'을 가진 이온음료를 마셔줘야 맹물보다 3배 빠르게 세포 속으로 수분이 흡수되면서, 혈중 알코올 독소를 물리적으로 흐리게 희석해줄 수 있어."
      }
    ];
  }
  
  // Set title
  title.textContent = rxData.title;
  
  // Render cards
  gridContainer.innerHTML = '';
  rxData.cards.forEach(card => {
    const cardEl = document.createElement('div');
    const isActive = activeFoodBooster && activeFoodBooster.id === card.id;
    cardEl.className = `rx-card ${isActive ? 'active-rx' : ''}`;
    
    const hasButton = card.type !== 'warning';
    
    cardEl.innerHTML = `
      <span class="rx-card-type type-${card.type}">${card.typeLabel}</span>
      <h3 class="rx-card-title">${card.title}</h3>
      <p class="rx-card-desc">${card.desc}</p>
      ${hasButton ? `
        <button type="button" class="btn-eat-food ${isActive ? 'active' : ''}" 
                onclick="eatFood('${card.id}', '${card.name}', ${card.reduction}, '${card.ingredient}')">
          ${isActive ? '⚡ 복용 완료' : '이 음식 먹기 ⚡'}
        </button>
      ` : ''}
    `;
    gridContainer.appendChild(cardEl);
  });
  
  // Set animations for bars after a tiny delay to trigger CSS transition
  setTimeout(() => {
    barAmino.style.width = rxData.amino + "%";
    barHydration.style.width = rxData.hydration + "%";
    barSugar.style.width = rxData.sugar + "%";
    
    valAmino.textContent = rxData.amino + "%";
    valHydration.textContent = rxData.hydration + "%";
    valSugar.textContent = rxData.sugar + "%";
  }, 50);
}

// Update the detailed formula breakdown section (Step 5)
function updateFormulaBreakdown() {
  const container = document.getElementById('formula-breakdown-details');
  const boosterText = activeFoodBooster 
    ? `${activeFoodBooster.name} 복용 (${Math.round(activeFoodBooster.reduction * 100)}% 단축)` 
    : "미적용";
  
  const kinetics = calculateEnzymeKinetics(currentBacValue, activeFoodBooster !== null);
  
  if (currentTrack === 'A') {
    const inputs = calculationInputs;
    
    // Format drinks for display
    let drinksDetail = [];
    if (inputs.drinks.soju > 0) drinksDetail.push(`소주 ${inputs.drinks.soju}잔(${inputs.drinks.soju * 50}ml)`);
    if (inputs.drinks.beer > 0) drinksDetail.push(`맥주 ${inputs.drinks.beer}캔/잔(${inputs.drinks.beer * 500}ml)`);
    if (inputs.drinks.makgeolli > 0) drinksDetail.push(`막걸리 ${inputs.drinks.makgeolli}병(${inputs.drinks.makgeolli * 750}ml)`);
    
    // Custom drinks display
    if (inputs.customDrinks && inputs.customDrinks.length > 0) {
      inputs.customDrinks.forEach(drink => {
        if (drink.count > 0) {
          drinksDetail.push(`${drink.name} ${drink.count}잔(${drink.count * drink.size}ml)`);
        }
      });
    }
    const drinksStr = drinksDetail.join(', ');

    // Format math steps for each drink
    let mathSteps = [];
    if (inputs.drinks.soju > 0) mathSteps.push(`소주: ${inputs.sojuAlcohol.toFixed(1)}g`);
    if (inputs.drinks.beer > 0) mathSteps.push(`맥주: ${inputs.beerAlcohol.toFixed(1)}g`);
    if (inputs.drinks.makgeolli > 0) mathSteps.push(`막걸리: ${inputs.makgeolliAlcohol.toFixed(1)}g`);
    
    if (inputs.customDrinks && inputs.customDrinks.length > 0) {
      inputs.customDrinks.forEach(drink => {
        if (drink.count > 0) {
          const drinkAlc = drink.count * drink.size * (drink.abv / 100) * 0.8;
          mathSteps.push(`${drink.name}: ${drinkAlc.toFixed(1)}g`);
        }
      });
    }
    const mathStepsStr = mathSteps.join(' | ');

    container.innerHTML = `
      <div class="formula-step">
        <span class="formula-step-title">1단계: 마신 술의 알코올 총량(g) 계산</span>
        <span class="formula-step-math">
          A = ∑(Volume × Alcohol% × 0.8)
          ${mathStepsStr ? `<br>=> ${mathStepsStr}` : ''}
          <br>=> 총 알코올량 = ${inputs.totalAlcoholGrams.toFixed(2)}g (${drinksStr})
        </span>
      </div>
      
      <div class="formula-step">
        <span class="formula-step-title">2단계: 음주 직후 최고 혈중 알코올 농도(%) 계산 (위드마크 공식)</span>
        <span class="formula-step-math">
          C0 = A / (BodyWeight × GenderFactor)
          <br>=> C0 = ${inputs.totalAlcoholGrams.toFixed(2)}g / (${inputs.weight}kg × ${inputs.genderFactor} [${inputs.gender}])
          <br>=> 최고 농도 = ${peakBacValue.toFixed(4)}%
        </span>
      </div>
      
      <div class="formula-step">
        <span class="formula-step-title">3단계: 경과 시간에 따른 알코올 자연 분해 계산 (보수적 계수 적용)</span>
        <span class="formula-step-math">
          Ct = C0 - (β × ElapsedTime)
          <br>=> Ct = ${peakBacValue.toFixed(4)}% - (0.010% × ${inputs.elapsed}시간)
          <br>=> 현재 농도 = ${currentBacValue.toFixed(4)}%
        </span>
      </div>
      
      <div class="formula-step">
        <span class="formula-step-title">4단계: 미카엘리스-멘텐 효소 동역학 기반 잔여 시간 계산 (미적분 모델링)</span>
        <span class="formula-step-math">
          d[S]/dt = - (Vmax × [S]) / (Km + [S])
          <br>=> 기질 [S] (현재 농도) = ${currentBacValue.toFixed(4)}%
          <br>=> Km (미카엘리스 상수) = ${kinetics.km.toFixed(3)}% | Vmax = ${kinetics.vmax.toFixed(3)}%
          <br>=> 현재 기질 농도 판정 = <strong>${kinetics.modelType}</strong>
          <br>=> 실시간 대사 속도 (reactionRate) = ${kinetics.rate.toFixed(5)}%/h
          <br>=> 남은 시간 = [S] / reactionRate = ${kinetics.hours.toFixed(2)}시간
          <br>=> 간 대사 부스터: ${boosterText}
          <br>=> 최종 해독 잔여 시간: ${(getAdjustedSeconds() / 3600).toFixed(2)}시간
        </span>
      </div>
    `;
  } else {
    // Track B
    container.innerHTML = `
      <div class="formula-step">
        <span class="formula-step-title">1단계: 음주측정기 측정값 기준 현재 농도 정의</span>
        <span class="formula-step-math">
          현재 농도 (Ct) = ${currentBacValue.toFixed(3)}% (측정기 입력값)
          <br>※ 최고 농도(C0)는 측정 시작 시점 농도로 가정하여 동일하게 ${currentBacValue.toFixed(3)}%로 적용합니다.
        </span>
      </div>
      
      <div class="formula-step">
        <span class="formula-step-title">2단계: 미카엘리스-멘텐 효소 동역학 기반 잔여 시간 계산 (미적분 모델링)</span>
        <span class="formula-step-math">
          d[S]/dt = - (Vmax × [S]) / (Km + [S])
          <br>=> 기질 [S] (현재 농도) = ${currentBacValue.toFixed(4)}%
          <br>=> Km (미카엘리스 상수) = ${kinetics.km.toFixed(3)}% | Vmax = ${kinetics.vmax.toFixed(3)}%
          <br>=> 현재 기질 농도 판정 = <strong>${kinetics.modelType}</strong>
          <br>=> 실시간 대사 속도 (reactionRate) = ${kinetics.rate.toFixed(5)}%/h
          <br>=> 남은 시간 = [S] / reactionRate = ${kinetics.hours.toFixed(2)}시간
          <br>=> 간 대사 부스터: ${boosterText}
          <br>=> 최종 해독 잔여 시간: ${(getAdjustedSeconds() / 3600).toFixed(2)}시간
        </span>
      </div>
    `;
  }
}
