import zipfile
import xml.etree.ElementTree as ET
import os

def read_docx(filename):
    try:
        with zipfile.ZipFile(filename) as docx:
            xml_content = docx.read('word/document.xml')
            tree = ET.fromstring(xml_content)
            ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
            paragraphs = []
            for p in tree.iterfind('.//w:p', ns):
                texts = [node.text for node in p.iterfind('.//w:t', ns) if node.text]
                if texts:
                    paragraphs.append(''.join(texts))
            return '\n'.join(paragraphs)
    except Exception as e:
        return f"Error reading {filename}: {e}"

def read_jam(filename):
    try:
        if zipfile.is_zipfile(filename):
            with zipfile.ZipFile(filename) as z:
                return f"JAM is a zip containing: {z.namelist()}"
        else:
            with open(filename, 'rb') as f:
                content = f.read(1000)
                return f"Not a zip. Header: {content[:100]}"
    except Exception as e:
        return str(e)

docs = ['Backend_Design_Document.docx', 'Personal_AI_Chatbot_Blueprint.docx']
out = []
for d in docs:
    out.append(f"=== {d} ===")
    out.append(read_docx(os.path.join(r'd:\chatbot', d)))

out.append("=== Complete Backend Workflow.jam ===")
out.append(read_jam(os.path.join(r'd:\chatbot', 'Complete Backend Workflow.jam')))

with open(os.path.join(r'd:\chatbot', 'extracted_content.txt'), 'w', encoding='utf-8') as f:
    f.write('\n\n'.join(out))
