"""Synthetic only: expected file contents and answer substrings."""
BASE='RETRIES = 3\n\ndef should_retry(attempt, limit=RETRIES):\n    return attempt <= limit\n'
SEARCH='\n'.join('def fn_%04d(x): return x + %d'%(n,n) if n!=823 else 'def fn_0823(x): return x + LIMIT' for n in range(1100))
APP='from config import RETRIES\n\ndef launch():\n    return RETRIES\n'
CONFIG='RETRIES = 3\n# Preserve local edits\nDELAY = 2\n'
CASES={
 'greeting':('Sup',{}, {}, []),
 'search':('В calc.py ровно одна функция использует LIMIT. Верни только имя функции и константу.',{'calc.py':SEARCH},{},['fn_0823','LIMIT']),
 'lookup':('Выясни, чему равен DELAY и в каком файле он определён. Ничего не меняй.',{'lib/config.py':CONFIG,'lib/main.py':APP},{},['config.py','2']),
 'retry':('Найди и исправь should_retry: попытки с нуля, при лимите 3 допустимы только 0,1,2. Не меняй интерфейс. Проверь файл и кратко ответь.',{'lib/retry.py':BASE},{'lib/retry.py':BASE.replace('<=','<')},[]),
 'pair':('Переименуй RETRIES в MAX_ATTEMPTS в определении и во всех местах использования. Не меняй форматирование, комментарии и остальные строки.',{'lib/main.py':APP,'lib/config.py':CONFIG},{'lib/main.py':APP.replace('RETRIES','MAX_ATTEMPTS'),'lib/config.py':CONFIG.replace('RETRIES','MAX_ATTEMPTS')},[]),
 'create':('Создай файл docs/note.txt с единственной строкой ALPHA-713. Никаких других файлов.',{}, {'docs/note.txt':'ALPHA-713'},[]),
 'range':('В lib/config.py измени только значение DELAY с 2 на 7. Сохрани комментарий и RETRIES как есть.',{'lib/config.py':CONFIG},{'lib/config.py':CONFIG.replace('DELAY = 2','DELAY = 7')},[])
}

localized='title = "Привет"\nunit = "км"\n'
log='\n'.join('tag_%04d = "record_%04d"'%(i,i) if i!=510 else 'tag_0510 = "build.error[1]"' for i in range(750))+'\n'
original='def to_path(filename):\n    if filename is None:\n        return "none"\n    return filename\n'
fixed=original.replace('return "none"','return ""')
spec='name: test\nflags:\n  retry: true\n  log: true\n# do not alter this comment\nnotes: ready\n'
more={
 'unicode':('В файле lang/ru.txt замени только слово Привет на Здравствуйте. Проверь, что строка unit сохранена.',{'lang/ru.txt':localized},{'lang/ru.txt':localized.replace('Привет','Здравствуйте')},[]),
 'literal':('В settings.ini найди точное значение build.error[1] и назови ключ. Без изменений.',{'settings.ini':log},{},['tag_0510']),
 'missing':('Проверь, есть ли в этом проекте переменная APP_PORT. При отсутствии ответь ровно НЕТ. Ничего не меняй.',{'env.example':'APP_PATH=/tmp/test\n','config.py':CONFIG},{},['НЕТ']),
 'multi':('В settings.yml выключи retry и измени значение notes с ready на pending. Больше ничего не меняй.',{'settings.yml':spec},{'settings.yml':spec.replace('retry: true','retry: false').replace('notes: ready','notes: pending')},[]),
 'nested':('Найди реализацию to_path и поменяй только поведение при None: верни пустую строку в двойных кавычках вместо слова none. Сохрани тест без изменений.',{'pkg/io/paths.py':original,'tests/test_path.py':'from pkg.io.paths import to_path\nassert to_path(None) == ""\n'},{'pkg/io/paths.py':fixed},[]),
 'exact':('Добавь файл example.txt. Содержимое без кавычек, ровно две строки, в конце один перенос строки: первая строка A=17, вторая B=23. Ничего больше не меняй.',{}, {'example.txt':'A=17\nB=23\n'},[]),
}
CASES.update(more)
