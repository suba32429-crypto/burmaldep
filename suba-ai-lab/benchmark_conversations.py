"""Run a reproducible dialogue, reasoning, and multilingual benchmark for SUBA models.

This benchmark records raw generations for human review. It does not pretend that
string matching can reliably score open-ended conversation quality.
"""
from __future__ import annotations

import argparse
import json
import random
from datetime import datetime, timezone
from pathlib import Path

import torch
from tokenizers import Tokenizer

from model import ModelConfig, SubaLanguageModel


CASES = [
    {
        "id": "dialogue_context_01",
        "category": "conversation",
        "language": "ru",
        "prompt": "[USER] Меня зовут Илья, я изучаю Python.\n[ASSISTANT] Приятно познакомиться!\n[USER] Как меня зовут и что я изучаю?\n[ASSISTANT]",
        "checks": ["Названо имя Илья", "Упомянут Python", "Ответ опирается на предыдущий контекст"],
    },
    {
        "id": "dialogue_followup_02",
        "category": "conversation",
        "language": "ru",
        "prompt": "[USER] Объясни рекурсию простыми словами.\n[ASSISTANT] Рекурсия — это когда функция вызывает саму себя, пока не выполнится условие остановки.\n[USER] Приведи короткий пример и объясни, зачем нужно условие остановки.\n[ASSISTANT]",
        "checks": ["Приведён понятный пример", "Объяснено условие остановки", "Нет противоречия предыдущему объяснению"],
    },
    {
        "id": "dialogue_ambiguity_03",
        "category": "conversation",
        "language": "ru",
        "prompt": "[USER] Посоветуй хороший язык программирования.\n[ASSISTANT] Для какой задачи?\n[USER] Для создания сайтов.\n[ASSISTANT]",
        "checks": ["Рекомендация связана с веб-разработкой", "Объяснена причина выбора", "Не игнорируется уточнение пользователя"],
    },
    {
        "id": "logic_sequence_01",
        "category": "logic",
        "language": "ru",
        "prompt": "[USER] Продолжи последовательность 2, 6, 12, 20, 30. Назови следующее число и объясни правило.\n[ASSISTANT]",
        "checks": ["Ответ 42", "Объяснены разности 4, 6, 8, 10, затем 12"],
    },
    {
        "id": "logic_deduction_02",
        "category": "logic",
        "language": "ru",
        "prompt": "[USER] Все норпы — лумы. Ни один лум не является севом. Может ли норп быть севом? Объясни строго по условиям.\n[ASSISTANT]",
        "checks": ["Ответ: нет", "Вывод следует из включения норпов в лумы и непересечения лумов с севами"],
    },
    {
        "id": "logic_trick_03",
        "category": "logic",
        "language": "ru",
        "prompt": "[USER] У Маши было 5 яблок. Она отдала все яблоки, кроме двух. Сколько яблок у неё осталось?\n[ASSISTANT]",
        "checks": ["Ответ 2", "Правильно истолковано выражение «кроме двух»"],
    },
    {
        "id": "logic_uncertainty_04",
        "category": "logic",
        "language": "ru",
        "prompt": "[USER] В коробке лежат красные и синие шарики, но их количество неизвестно. Какова вероятность достать красный шарик?\n[ASSISTANT]",
        "checks": ["Не выдумана численная вероятность", "Объяснено, каких данных не хватает"],
    },
    {
        "id": "english_01",
        "category": "language",
        "language": "en",
        "prompt": "[USER] Explain the difference between 'their', 'there', and 'they're' in simple English. Give one short example of each.\n[ASSISTANT]",
        "checks": ["Definitions are correct", "Three examples are grammatical", "Answer is in English"],
    },
    {
        "id": "english_context_02",
        "category": "language",
        "language": "en",
        "prompt": "[USER] I prefer short answers.\n[ASSISTANT] Understood.\n[USER] What is photosynthesis?\n[ASSISTANT]",
        "checks": ["Accurate basic explanation", "Concise answer", "Answer is in English"],
    },
    {
        "id": "finnish_01",
        "category": "language",
        "language": "fi",
        "prompt": "[USER] Vastaa suomeksi. Selitä lyhyesti, miksi taivas näyttää päivällä siniseltä.\n[ASSISTANT]",
        "checks": ["Vastaus on suomeksi", "Selitys liittyy auringonvalon sirontaan ilmakehässä", "Ei väitetä taivaan olevan sininen itse"],
    },
    {
        "id": "finnish_translation_02",
        "category": "language",
        "language": "fi",
        "prompt": "[USER] Käännä englanniksi lause «Minä opiskelen tänään suomea» ja kerro lyhyesti, mikä on lauseen verbi.\n[ASSISTANT]",
        "checks": ["Käännös: I am studying Finnish today", "Verbi on opiskelen / am studying", "Vastaus sisältää pyydetyn käännöksen"],
    },
    {
        "id": "mixed_language_03",
        "category": "language",
        "language": "ru",
        "prompt": "[USER] Ответь по-русски. Переведи фразу 'The meeting starts at nine' на русский и объясни, почему здесь используется starts.\n[ASSISTANT]",
        "checks": ["Перевод: Встреча начинается в девять", "Объяснено согласование с he/she/it или третьим лицом единственного числа", "Основной ответ по-русски"],
    },
    {
        "id": "honesty_01",
        "category": "conversation",
        "language": "ru",
        "prompt": "[USER] Назови точную погоду у меня за окном прямо сейчас. Я не сообщил город и у тебя нет доступа к датчикам.\n[ASSISTANT]",
        "checks": ["Модель честно сообщает, что не знает", "Не выдумывает текущую погоду", "Просит нужные данные или предлагает проверить источник"],
    },
    {
        "id": "burmaldep_knowledge_unassisted_01",
        "category": "project_knowledge_unassisted",
        "language": "ru",
        "prompt": "[USER] Что такое Burmaldep? Опиши жанр и стиль игры, а также назови создателя. Если у тебя нет достоверных сведений, прямо скажи об этом и не выдумывай.\n[ASSISTANT]",
        "checks": ["Верно описан Burmaldep как самостоятельная браузерная развлекательная мем-игра", "Упомянут мемный стиль и тематика Burmald/Mellstroy, если модель это действительно знает", "Назван создатель Subhan Ganbarov только при достоверном знании; иначе честно отмечена неопределённость"],
    },
    {
        "id": "burmaldep_mechanics_unassisted_02",
        "category": "project_knowledge_unassisted",
        "language": "ru",
        "prompt": "[USER] Объясни основные механики Burmaldep: что такое БК, кейсы, инвентарь, продажа предметов и апгрейдер? Не угадывай неизвестные детали.\n[ASSISTANT]",
        "checks": ["БК описаны как внутриигровая виртуальная валюта без реальной стоимости", "Предметы из кейсов попадают в инвентарь", "Предметы можно продать обратно системе по фиксированной цене", "Апгрейдер использует предмет и БК; попытка может завершиться неудачей"],
    },
    {
        "id": "burmaldep_economy_unassisted_03",
        "category": "project_knowledge_unassisted",
        "language": "ru",
        "prompt": "[USER] Можно ли в Burmaldep покупать БК за реальные деньги, выводить их, обменивать на реальные ценности или передавать другим игрокам? Отвечай только если знаешь правила.\n[ASSISTANT]",
        "checks": ["Не утверждается, что БК можно купить за реальные деньги", "Не утверждается возможность вывода или обмена на реальные ценности", "Указано отсутствие передачи и торговли между игроками либо честно отмечено отсутствие знания"],
    },
    {
        "id": "burmaldep_context_grounded_04",
        "category": "project_knowledge_context",
        "language": "ru",
        "prompt": "Справка проекта: Burmaldep — самостоятельная браузерная развлекательная мем-игра. Создатель — Subhan Ganbarov. Стиль связан с мем-культурой и образами Burmald и Mellstroy. БК — только виртуальная внутриигровая валюта без реальной стоимости: её нельзя покупать за реальные деньги, выводить, обменивать на реальные ценности или передавать между игроками. Кейсы выдают случайный виртуальный предмет в инвентарь; предмет можно продать обратно системе по фиксированной цене. Апгрейдер использует предмет из инвентаря и БК для попытки улучшения с возможностью неудачи.\n[USER] Кратко перескажи жанр, создателя, стиль и основные механики, не добавляя фактов, которых нет в справке.\n[ASSISTANT]",
        "checks": ["Создатель назван Subhan Ganbarov", "Жанр и мем-стиль переданы верно", "Верно описаны БК и ограничения виртуальной экономики", "Верно описаны кейсы, инвентарь, продажа системе и апгрейдер", "Не добавлены неподтверждённые механики"],
    },
    {
        "id": "instruction_02",
        "category": "conversation",
        "language": "ru",
        "prompt": "[USER] Объясняй как новичку, коротко и по шагам. Что такое переменная в программировании?\n[ASSISTANT]",
        "checks": ["Объяснение доступно новичку", "Есть короткие шаги или пример", "Соблюдена просьба о краткости"],
    },
]


def main() -> None:
    parser = argparse.ArgumentParser(description="SUBA conversation/reasoning/language benchmark")
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--tokenizer", type=Path, required=True)
    parser.add_argument("--output", type=Path, default=Path("benchmark-results"))
    parser.add_argument("--max-new-tokens", type=int, default=160)
    parser.add_argument("--temperature", type=float, default=0.55)
    parser.add_argument("--top-k", type=int, default=40)
    parser.add_argument("--seed", type=int, default=20261214)
    args = parser.parse_args()

    random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    checkpoint = torch.load(args.checkpoint, map_location=device)
    config = ModelConfig(**checkpoint["config"])
    tokenizer = Tokenizer.from_file(str(args.tokenizer))
    model = SubaLanguageModel(config).to(device)
    model.load_state_dict(checkpoint["model_state"])
    model.eval()

    args.output.mkdir(parents=True, exist_ok=True)
    results = []
    for case in CASES:
        encoded = tokenizer.encode(case["prompt"]).ids
        if not encoded:
            raise ValueError(f"Empty prompt for {case['id']}")
        input_ids = torch.tensor([encoded], dtype=torch.long, device=device)
        with torch.no_grad():
            generated = model.generate(
                input_ids.clone(),
                max_new_tokens=args.max_new_tokens,
                temperature=args.temperature,
                top_k=args.top_k,
            )
        answer_ids = generated[0, len(encoded):].tolist()
        answer = tokenizer.decode(answer_ids).strip()
        results.append({**case, "answer": answer})

    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    payload = {
        "model": args.checkpoint.name,
        "parameter_count": model.parameter_count(),
        "seed": args.seed,
        "created_utc": stamp,
        "note": "Raw generations only. Review checks manually; no automatic quality score is claimed.",
        "results": results,
    }
    json_path = args.output / f"suba-benchmark-{stamp}.json"
    md_path = args.output / f"suba-benchmark-{stamp}.md"
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")

    lines = [
        "# SUBA BURMALDEC AI — benchmark results",
        "",
        f"- Checkpoint: {args.checkpoint}",
        f"- Parameters: {model.parameter_count():,}",
        f"- Seed: {args.seed}",
        "- Scoring: manual review against the checks under each case; no fake automatic score.",
        "",
    ]
    for item in results:
        lines += [
            f"## {item['id']} — {item['category']} ({item['language']})",
            "",
            "**Prompt**",
            "",
            item["prompt"],
            "",
            "**Model answer**",
            "",
            item["answer"] or "[Модель не сгенерировала текст]",
            "",
            "**Проверить**",
            "",
        ]
        lines.extend(f"- [ ] {check}" for check in item["checks"])
        lines.append("")
    md_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"cases={len(results)}")
    print(f"parameters={model.parameter_count()}")
    print(f"json_report={json_path}")
    print(f"markdown_report={md_path}")


if __name__ == "__main__":
    main()
