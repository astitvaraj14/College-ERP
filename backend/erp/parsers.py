"""
PDF and CSV parsing utilities for marksheet imports.
Supports multi-page PDFs with merged two-row headers (T1, T2, T3, Project+Assign),
AB/ABSENT handling, headerless continuation tables on Page 2+,
and auto-detection of Subject Code, Subject Name, Semester, Section, and Max Marks.
"""
import csv
import io
import re
from typing import List, Dict, Any, Optional

try:
    import pdfplumber
except ImportError:
    pdfplumber = None

try:
    from pypdf import PdfReader
except ImportError:
    PdfReader = None


COLUMN_MAP = {
    'usn': 'usn', 'USN': 'usn', 'Usn': 'usn',
    'student_usn': 'usn', 'StudentUSN': 'usn', 'STUDENT USN': 'usn', 'University USN': 'usn',
    'name': 'name', 'Name': 'name', 'NAME': 'name', 'Student Name': 'name',
    'STUDENT NAME': 'name', 'Student_Name': 'name',
    'T1': 'ia1', 'IA1': 'ia1', 'IA-1': 'ia1', 'IA 1': 'ia1',
    'TEST1': 'ia1', 'Test 1': 'ia1', 'CIE1': 'ia1', 'CIE-1': 'ia1',
    'T2': 'ia2', 'IA2': 'ia2', 'IA-2': 'ia2', 'IA 2': 'ia2',
    'TEST2': 'ia2', 'Test 2': 'ia2', 'CIE2': 'ia2', 'CIE-2': 'ia2',
    'T3': 'ia3', 'IA3': 'ia3', 'IA-3': 'ia3', 'IA 3': 'ia3',
    'TEST3': 'ia3', 'Test 3': 'ia3', 'CIE3': 'ia3', 'CIE-3': 'ia3',
    'Assignment': 'assignment', 'ASSIGNMENT': 'assignment', 'Assign': 'assignment',
    'ASSIGN': 'assignment', 'Project+Assign': 'assignment', 'Assign+Project': 'assignment',
    'Project': 'project', 'PROJECT': 'project', 'Proj': 'project',
    'Lab': 'lab', 'LAB': 'lab', 'Lab Marks': 'lab',
    'Practical': 'practical', 'PRACTICAL': 'practical',
    'External': 'external', 'EXTERNAL': 'external', 'SEE': 'external',
    'see': 'external', 'Ext': 'external', 'EXT': 'external',
    'Total': 'total', 'TOTAL': 'total', 'CIE': 'total_internal',
}


def normalize_column(col: str) -> str:
    col = re.sub(r'\s+', ' ', (col or '').replace('\n', ' ')).strip()
    if col in COLUMN_MAP:
        return COLUMN_MAP[col]
    for k, v in COLUMN_MAP.items():
        if k.lower() == col.lower():
            return v
    return col.lower().replace(' ', '_').replace('-', '_')


def parse_score_cell(val: Any):
    """Return (float_or_None, is_absent_bool)."""
    if val is None:
        return None, False
    s = str(val).strip().upper()
    if s in ('AB', 'ABSENT', 'A'):
        return None, True
    if s in ('', 'NA', 'N/A', '-', '--'):
        return None, False
    try:
        return float(s), False
    except (ValueError, TypeError):
        return None, False


def _merge_two_row_headers(r1: List[str], r2: List[str]) -> List[str]:
    """Merge a two-row header where row 1 has spanning cells and row 2 has sub-headers (e.g. T1, T2, T3)."""
    max_len = max(len(r1), len(r2))
    merged = []
    for i in range(max_len):
        c1 = re.sub(r'\s+', ' ', r1[i]).strip() if i < len(r1) else ''
        c2 = re.sub(r'\s+', ' ', r2[i]).strip() if i < len(r2) else ''
        if c2 and normalize_column(c2) in COLUMN_MAP.values():
            merged.append(c2)
        elif c1 and normalize_column(c1) in COLUMN_MAP.values():
            merged.append(c1)
        else:
            merged.append(c2 or c1)
    return merged


def _is_header_row(row: List[str]) -> bool:
    header_keywords = {
        'usn', 'name', 'student', 'ia1', 'ia2', 'ia3', 'ia-1', 'ia-2', 'ia-3',
        't1', 't2', 't3', 'test', 'assignment', 'project', 'project+assign',
        'lab', 'practical', 'external', 'see', 'total', 'sl', 'sl.no', 'sl no', 'cie', 'marks'
    }
    count = 0
    for c in row:
        cleaned = re.sub(r'\s+', ' ', (c or '').replace('\n', ' ')).strip().lower().rstrip('.')
        if cleaned in header_keywords or normalize_column(cleaned) in ('usn', 'ia1', 'ia2', 'ia3', 'assignment', 'external'):
            count += 1
    return count >= 2


def _detect_metadata(text: str, result: dict):
    """Auto-detect subject code, subject name, semester, section, max marks from PDF text."""
    code_match = re.search(r'\b(\d{2}[A-Z]{2,4}\d{2,3})\b', text)
    if code_match:
        result['subject_code'] = code_match.group(1)
        # Try capturing subject name right after subject code on the same line
        after_code = re.search(
            rf'{re.escape(result["subject_code"])}\s*[-–:]?\s*([A-Za-z0-9 &,/()-]{{4,60}})',
            text
        )
        if after_code:
            result['subject_name'] = after_code.group(1).strip().split('\n')[0].strip()

    sem_match = re.search(r'(?:Semester|Sem)[:\s\-]*([1-8])', text, re.IGNORECASE)
    if sem_match:
        result['semester'] = int(sem_match.group(1))

    sec_match = re.search(r'(?:Section|Sec)[:\s\-]*([A-D])\b', text, re.IGNORECASE)
    if sec_match:
        result['section'] = sec_match.group(1).upper()

    max_int_match = re.search(r'(?:Max\.?\s*(?:CIE|Internal)|CIE\s*Max)[:\s]*(\d{2,3})', text, re.IGNORECASE)
    if max_int_match:
        result['max_marks']['internal'] = int(max_int_match.group(1))

    max_ext_match = re.search(r'(?:Max\.?\s*(?:SEE|External)|SEE\s*Max)[:\s]*(\d{2,3})', text, re.IGNORECASE)
    if max_ext_match:
        result['max_marks']['external'] = int(max_ext_match.group(1))


def _parse_data_row(row: List[str], headers: List[str]) -> Optional[dict]:
    if len(row) < len(headers):
        row = row + [''] * (len(headers) - len(row))

    data = {'absent_fields': []}
    for i, header in enumerate(headers):
        if i >= len(row):
            continue
        cell = re.sub(r'\s+', ' ', row[i]).strip()
        if header == 'usn':
            data['usn'] = cell.upper()
        elif header == 'name':
            data['name'] = cell
        elif header in ('ia1', 'ia2', 'ia3', 'assignment', 'project',
                        'lab', 'practical', 'external', 'total'):
            val, is_ab = parse_score_cell(cell)
            data[header] = val
            if is_ab:
                data['absent_fields'].append(header)

    usn = data.get('usn', '')
    if not usn or not re.search(r'[A-Z0-9]{5,}', usn):
        return None
    return data


def extract_marks_from_pdf(file_bytes: bytes) -> Dict[str, Any]:
    """
    Extract USN-wise marks across all pages of uploaded PDFs.
    Handles merged two-row headers, AB/ABSENT, and headerless continuation tables on Page 2+.
    """
    if pdfplumber is None:
        raise ImportError("pdfplumber is required for PDF extraction.")

    result = {
        'subject_code': None,
        'subject_name': None,
        'semester': None,
        'section': None,
        'max_marks': {},
        'students': [],
        'headers': [],
        'warnings': [],
        'pages_processed': 0,
    }

    all_rows = []
    detected_headers = None

    with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
        result['pages_processed'] = len(pdf.pages)
        if pdf.pages:
            first_text = pdf.pages[0].extract_text() or ''
            _detect_metadata(first_text, result)

        for page in pdf.pages:
            tables = page.extract_tables() or []
            if not tables:
                tables = page.extract_tables({"vertical_strategy": "text", "horizontal_strategy": "text"}) or []

            for table in tables:
                if not table:
                    continue

                idx = 0
                while idx < len(table):
                    cleaned = [str(c).strip() if c else '' for c in table[idx]]
                    if all(c == '' or c == 'None' for c in cleaned):
                        idx += 1
                        continue

                    if _is_header_row(cleaned):
                        # Check if next row is a second header row (merged two-row header)
                        if idx + 1 < len(table):
                            next_cleaned = [str(c).strip() if c else '' for c in table[idx + 1]]
                            if _is_header_row(next_cleaned) and not re.search(r'\d[A-Z]{2}\d{2}', ' '.join(next_cleaned)):
                                merged = _merge_two_row_headers(cleaned, next_cleaned)
                                if detected_headers is None:
                                    detected_headers = [normalize_column(c) for c in merged]
                                    result['headers'] = merged
                                idx += 2
                                continue

                        if detected_headers is None:
                            detected_headers = [normalize_column(c) for c in cleaned]
                            result['headers'] = cleaned
                        idx += 1
                        continue

                    if detected_headers:
                        student_data = _parse_data_row(cleaned, detected_headers)
                        if student_data:
                            all_rows.append(student_data)
                    idx += 1

    seen = set()
    for row in all_rows:
        usn = row.get('usn', '').upper()
        if usn and usn not in seen:
            seen.add(usn)
            result['students'].append(row)

    if not result['students']:
        result['warnings'].append('No student data could be extracted from the PDF.')

    return result


def parse_csv_marks(file_content: str, dry_run: bool = False) -> Dict[str, Any]:
    result = {
        'subject_code': None,
        'students': [],
        'headers': [],
        'warnings': [],
        'errors': [],
        'dry_run': dry_run,
    }

    reader = csv.DictReader(io.StringIO(file_content))
    if not reader.fieldnames:
        result['errors'].append('CSV file has no headers.')
        return result

    result['headers'] = list(reader.fieldnames)
    normalized_headers = {normalize_column(h): h for h in reader.fieldnames}

    if 'usn' not in normalized_headers:
        result['errors'].append('CSV must contain a USN column.')
        return result

    for row_num, row in enumerate(reader, start=2):
        student_data = {'absent_fields': []}
        for norm_key, orig_key in normalized_headers.items():
            val = (row.get(orig_key) or '').strip()
            if norm_key == 'usn':
                student_data['usn'] = val.upper()
            elif norm_key == 'name':
                student_data['name'] = val
            elif norm_key in ('ia1', 'ia2', 'ia3', 'assignment', 'project',
                              'lab', 'practical', 'external'):
                parsed_val, is_ab = parse_score_cell(val)
                student_data[norm_key] = parsed_val
                if is_ab:
                    student_data['absent_fields'].append(norm_key)

        if student_data.get('usn'):
            result['students'].append(student_data)
        else:
            result['warnings'].append(f'Row {row_num}: Missing USN, skipped.')

    return result


def generate_csv_template() -> str:
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        'USN', 'Name', 'IA1', 'IA2', 'IA3',
        'Assignment', 'Project', 'Lab', 'External'
    ])
    writer.writerow([
        '1DB21CS001', 'John Doe', '18', '16', '19',
        '8', '', '', '72'
    ])
    return output.getvalue()
