# Course map

## Introduction

You are required to create a knowledge map.

In the map, there are several knowledge modules. At first they are not marked. After a student finish a module, the module is marked on the website. When a student finish a given set of modules, student will be awarded, and there should be a fantastic visual effect. When a student click a module, the student can know the details of the module, and choose whether to study the module. If student studied a module in that way, the data of the student should be updated and the website should be updated. Moreover, there should be a way for a student to see the result. Now there is only one student, and you don't need to consider multiple users.

## Resources

### /assets

In the folder, there is a picture from Slay the Spire 2, which shows my preferred style of map.

### requirements.xlsx

In sheet 1, there are information about knowledge modules.

Module_ID is the module's id.

Module_Name is the module's name.

Prerequisite contains the module's required modules' id. If there are multiple, they are seperated by blank space.

In sheet 2, there are information about awards.

Award_ID is the award's id.

Award_Name is the award's name.

Prerequisite contains the award's required modules' id. If there are multiple, they are seperated by blank space.

### student_info.xlsx

student_id is the student's id.

student_name is the student's name.

module_id is module's id. For each student, there will be records of all existing modules.

is_complete shows whether the student with given id and name completes the corresponding id with given module_id.

## Run website

1. Install dependencies: `pip install flask pandas openpyxl`
2. Start app: `python app.py`
3. Open: `http://127.0.0.1:5000`

## Features implemented

1. Slay-the-Spire-style module map view (using the image in `/assets` as visual background)
2. Module cards with lock/unlock/completed states based on prerequisites
3. Module detail panel with "Study this module" action
4. Study action updates `student_info.xlsx` and refreshes website state
5. Award system based on module prerequisites from sheet 2
6. Fantastic visual effect (confetti) when a new award is earned
7. Result view showing completed modules and earned awards
